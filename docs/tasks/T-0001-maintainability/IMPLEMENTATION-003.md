# T-0001 · IMPLEMENTATION-003 · Phase 2 响应交接修订

仅适用 [PLAN-001 的 W-004～W-005](PLAN-001.md#L46-L47)。本阶段候选已自检，待独立复审；未进入 Phase 3，未集成或发布。

## 1. 候选与历史报告

- `D:\project\dsh-antigravity-gateway` 的 `main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9` 加未提交改动，22 个非文档差异路径摘要 `b51118146310bb6840ca4ffb47eefe834418f3a7`，按[进度中的算法](PROGRESS.md#证据快照)核对。未暂存；别的分支或 worktree 不自动包含候选。
- [IMPLEMENTATION-002](IMPLEMENTATION-002.md)仅对应 `4c29662334974ced90b96b6a48d9fce88f8c399f`。其报告的正文收尾修复、177 项测试、实包和公开声明证据仍属于旧候选；[REVIEW-002](REVIEW-002.md#L47-L70)否定的是将这些证据推广到响应交接时序。该范围的等价性须重验。因适配器和传输两层的 Phase 2 边界提取均有调整，按修订候选单独报告，不改两份历史实施及两份历史审查报告。
- 本轮只处理仍开放的 R-004；复审已关闭 R-001、R-002、R-003、R-005，本轮只随全量回归重验。逐项追踪见 [FIXES](FIXES.md#review-002-后的-r-004-修订)。没有新接口、依赖、数据格式、授权策略或 Phase 3 行为变化。

## 2. 实际修改与对照

- [适配器](../../../src/dsh/adapter.ts#L317-L355)：端点回退循环在 `stream` 中直接等待传输；撤掉多一层 Promise 的私有转发。保留纯重试门槛、端点顺序、错误映射、正文清理位置及归档的自动轮切默认值。
- [传输](../../../src/core/transport/http-client.ts#L98-L178)：`fetch` 与 `request` 各自直接等待底层 fetch，仅共享同步的取消监听、计时器初始化与释放。POST 正文访问仍在原映射范围内，保留 `TRANSPORT` 与原 `cause`；常规 `fetch` 透传拒绝，不改 URL 校验和超时范围。
- [响应交接测试](../../../tests/adapter-cancellation.test.mjs#L84-L182)：现有正文收尾六例全部保留，新增七例：实际 `AgyTransport` 的 400、401、429、200，以及直接假 transport 的 400、401、429。夹具只用内存响应和微任务，断言一次请求、错误码、强刷、配额标记及唯一终态；微任务编号是对照窗口，不是稳定 API 或真实宿主触发率。

| 响应 | 修订候选与重建的 Phase 2 前基线均观察到 |
|---|---|
| 400 | `CONTEXT_WINDOW_EXCEEDED` |
| 401 | 进入一次强刷、终态 `ABORTED` |
| 429 | `RATE_LIMIT`、额度耗尽标记一次、不切号 |
| 200 | 保留已发文本和 `block-end`，发出唯一的 `finish:aborted` |

## 3. 验证证据

Windows x64，Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`。使用隔离副本、已安装依赖、临时 profile；验证命令采用离线 npm 配置并禁用更新提醒，不修改现有工作区生成物或依赖。基线从 HEAD 加原有自动轮切改动重建，先对照 13 个差异路径摘要 `597eda72cd7d47ae3819b8ded47c5e5c2fef6735`，再加入当前夹具并编译，不依赖旧工作区的 `lib/`。所有临时副本、对照和制品已清理。

| 检查 | 实测 |
|---|---|
| 各编译版本 `node --test --test-isolation=none --test-reporter=tap tests/adapter-cancellation.test.mjs` | 重建基线 13/13；原复审候选 6/13（新增七例全红）；在基线上单换原候选适配器 6/13，单换原候选传输 9/13，失败均符合各自影响范围；修订候选 13/13。红对照退出 1，基线和修订退出 0。 |
| 两套 `tsc --noEmit`、`node scripts/clean.mjs`、`tsc -p tsconfig.json` | 分别退出 0；AST 对照过滤私有成员及附属注释后，基线 30 个既有公开声明无差异，保留此前新增的两个内部模块声明；与原复审候选比较，32 个声明公开部分亦无差异。 |
| `npm run verify`（默认隔离）及 `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | 默认验证退出 1：类型与构建通过，19 个测试文件启动子进程时 `spawn EPERM`。新构建以进程内模式运行，184/184、0 失败/跳过/取消/TODO，退出 0。 |
| `release-check --tag v0.2.0`、`npm pack --offline --pack-destination archive`、checksum 生成和 `--verify` | 分别退出 0，实际运行 prepack；归档 141 项、194135 字节、SHA-256 `dd2fa5492ae579ee44a9a2f2b239086e6ec789b942072fa8af3bc82a2af182af`。带 `--archive-dir` 的校验脚本因内部 `spawnSync tar EPERM` 退出 1；通过 npm 的 tar 模块核对实际白名单、解包，入口 `apply`／旧别名加载成功，两个内部路径仍不导出。未在 DSH 安装。 |
| `git diff --check HEAD`、候选与历史 SHA-256 核对 | 退出 0；没有暂存。原 [REVIEW-001](REVIEW-001.md)、[REVIEW-002](REVIEW-002.md)、[IMPLEMENTATION-001](IMPLEMENTATION-001.md)、[IMPLEMENTATION-002](IMPLEMENTATION-002.md) 的内容摘要前后不变。 |

## 4. 回滚与复审

需要回滚时只反向处理本轮两个实现文件的差异，不整文件恢复到 HEAD；保留七个回归用例，以便识别原候选仍会失败。默认测试子进程和完整归档脚本仍需支持的 runner 核对；洁净安装、跨平台 CI、最低 Node、真实 DSH 安装/升级及 Google 未验证。独立复审请优先核对新指纹、原生响应对照和两个单层负对照，再复跑全量与实际归档。不据此进入 Phase 3、作最终验收或发布。