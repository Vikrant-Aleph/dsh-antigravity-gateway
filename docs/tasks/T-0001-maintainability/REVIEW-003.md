# T-0001 · REVIEW-003 · Phase 2 独立复审

**结论：`W-004`～`W-005` 阶段复审通过，R-004 关闭。** 与 Phase 2 前基线相比，修订候选恢复了两层响应交接和原正文收尾的取消行为。R-005 未回归，R-001～R-003 维持 [REVIEW-002](REVIEW-002.md#L40-L50) 的结论；本轮没有发现新增阻断。默认子进程门禁仍需合适的 runner，本结论不等于 Phase 3–5 授权、最终验收、集成或发布。

2026-11-29（UTC+08:00）。本次复审未参与实现；依据 [任务页](TASK.md#L3-L9)、[W-004～W-005](PLAN-001.md#L46-L47)、[修复交接](FIXES.md#L33-L42)和[当前实施报告](IMPLEMENTATION-003.md)。唯一登记 worktree 的 `main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9`，暂存区为空；本次从未提交内容重算的 22 个非文档路径摘要是 `b51118146310bb6840ca4ffb47eefe834418f3a7`，隔离副本逐路径字节一致。对照从 HEAD 加原有工作区改动重建：恢复四个 Phase 2 实现，将原有自动轮切默认、动态 getter 及断言加入适配器和测试，重算 13 条路径得 `597eda72cd7d47ae3819b8ded47c5e5c2fef6735` 后才编译、运行目标夹具；未复用工作区生成物或假设其他分支可见。

## R-004：恢复响应交接，保留取消政策

[适配器](../../../src/dsh/adapter.ts#L317-L355)在 `stream` 的端点回退循环直接 `await transport.request()`，与基线相同；错误正文读取、`cancelResponse()` 和重试判断没有再跨一层 async helper。[传输](../../../src/core/transport/http-client.ts#L98-L178)让 `fetch`／`request` 各直接等待底层 fetch，只复用同步计时器与取消监听的安装和清理；未改变正常调用的正文所有权。两个边界都没有上一候选新增的 Promise 接管。

[13 项取消用例](../../../tests/adapter-cancellation.test.mjs#L7-L182)在重建基线和候选均 13/13、退出 0。其中 6 项覆盖原正文收尾；7 项从原生内存响应返回时排入取消（实际 `AgyTransport` 加合成 `fetchImpl`：400/401/429/200；直接假 transport：400/401/429）。各组只有一次请求。400 保留 `CONTEXT_WINDOW_EXCEEDED`，401 启动一次强刷并以 `ABORTED` 结束，429 保留一次配额标记和 `RATE_LIMIT`，200 保留文本与 `block-end`、仅一个 `finish:aborted`。这些微任务窗口用于比较版本，不是宿主时序保证。

独立负对照只改临时编译副本，一次只在一个边界插入 `await Promise.resolve()`：在适配器收到响应后插入时，7 项新用例全部失败，原六项通过（6/13，退出 1）；只在真实传输收到 fetch 响应、返还给调用者之前插入时，真实传输 4 项失败，直接假传输 3 项及原六项通过（9/13，退出 1）。两条边界分别有能失败的回归保护，不依赖同时改坏两处。

## 其余契约与门禁

- **R-005**：[POST](../../../src/core/transport/http-client.ts#L126-L155)仍在 `try` 中读 `body`。[访问器及 URL／通用 fetch 夹具](../../../tests/transport.test.mjs#L206-L233)基线与候选均通过，保留 `TRANSPORT` 和同一 `cause`、坏 URL 不请求网络、普通 fetch 透传拒绝。另用合成 fetch 拒绝，对照验证两版 `ABORTED`、`TIMEOUT`、`TRANSPORT` 和同一 `cause`；取消信号原因正确转发，等待结束无遗留 abort 监听（合计 6/6）。
- **公开面**：30 个既有 `.d.ts` 的公开 AST（过滤私有成员、注释）无差异；另两份声明仅对应既有内部接缝。包根 19 个运行时导出名一致，解包入口可导入 `apply`、旧别名仍相同；两条内部包名深路径不导出。
- **测试**：在临时 profile 中屏蔽环境 OAuth 覆盖，使用合成数据和本机回环；全局 fetch 回环守卫记录非回环尝试为 0。在 Windows / Node `24.18.0` 上，服务端／客户端类型检查及构建通过，`--test-isolation=none` 全量 184/184（无失败、跳过、取消或 TODO）。默认 `npm run verify` 的类型检查与构建成功，19 个测试文件均因 `spawn EPERM` 未启动，命令退出 1，未把进程内测试记为默认门禁通过。
- **制品**：离线 npm、禁用 update notifier、隔离配置和缓存。版本身份检查通过；`npm pack --offline` 实际执行 prepack，制品 141 项、194135 字节，SHA-256 `dd2fa5492ae579ee44a9a2f2b239086e6ec789b942072fa8af3bc82a2af182af`，生成和验证 checksum 均通过。直接用系统 `tar` 核对完整白名单、解包，必需文件齐全，未进包任务文档、源码树、测试、脚本、依赖或缓存。带 `--archive-dir` 的脚本仍因 `spawnSync tar EPERM` 退出 1；直接 tar 核对不是该门禁通过。

`git diff --check HEAD` 通过。未做洁净安装、最低 Node、跨平台矩阵或真实 DSH 安装、覆盖、回滚；未调用 Google、读取用户凭据或测试真实配额切换。只读审查未更新业务、台账、任务状态或历史报告，不提交、不发布。
