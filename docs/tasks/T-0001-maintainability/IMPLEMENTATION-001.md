# T-0001 · IMPLEMENTATION-001 · Phase 2 阶段交付

2026-11-28 · 实施者自检通过。本报告只覆盖 [PLAN-001](PLAN-001.md#3-文件对照与分段任务) 中已获准的 `W-004`、`W-005`，不等同于 Phase 5 全量交付、独立复审或发布许可。批准记录和当前候选指针见 [TASK](TASK.md)。

## 1. 候选与基线

- 规格：[SPEC-001](SPEC-001.md)；行为基准：[AUDIT-001 §2](AUDIT-001.md#2-行为基线矩阵) 及 [Phase 2 实施基线](PROGRESS.md#phase-2-实施基线)。`main` / HEAD `0228d1a384b637fcce0a4593ad4f9c727ab00af9`，唯一当前 worktree。候选是这个 HEAD **加工作区改动**，不是 `v0.2.0` 标签产物。
- `src/`、`tests/` 和客户端相对于 HEAD 的 19 个 modified/untracked 路径内容摘要：`23ec954e64c83d4a03f1263d20436175af5e930e`（按 [进度中的 SHA256 / Git 汇总方法](PROGRESS.md#phase-2-实施基线)）。纳入摘要的历史源码改动仍属 [归档的 5h／自动轮切局部修复](../../../TASK.md)，不冒计入本阶段。
- 本阶段只改下表四个实现文件、四个测试文件和本任务文档。未删除测试，未改浏览器、运行配置、RPC、发布流程、依赖或四层依赖方向。未暂存、提交、合并、推送、安装或发布；工作区外不能直接看到此未提交候选。

## 2. 实际实现

| 任务 | 变更与证据 | 已保留的关键行为 |
|---|---|---|
| `W-004` | 先写四条测试并在未变更业务源码前运行：[v2 vault 重开和服务镜像](../../../tests/credentials.test.mjs#L210-L231)、[登录取消后原端口重试](../../../tests/auth.test.mjs#L109-L215)、[OAuth fetch 与私有 POST 的请求/响应边界](../../../tests/transport.test.mjs#L165-L205)、[备用端点沿用模型/档位/请求体](../../../tests/adapter.test.mjs#L240-L269)。 | 旧账号不因取消丢失；同一 v2 数据在宿主服务和本地镜像可重读；OAuth 和私有 POST 保留不同头，响应正文由调用方读取；传输 fallback 重用原模型与请求。已有默认关闭、写过的偏好、RPC/入口、输出后不重放等断言继续运行。 |
| `W-005` 存储 | [credentials](../../../src/core/credentials.ts#L130-L159)：集中服务 grant 写入和文件镜像的读取、原子写入、删除；[现有失败决策](../../../src/core/credentials.ts#L219-L246) 和服务优先顺序仍由 `CredentialStore` 控制。依旧用已有结构接口注入伪服务，不添加公共 API。 | 读取 v1/v2；单账号实际仍写 v1 形状，多账号写 v2，维持本阶段举证的现行格式。无迁移、无兼容字段变化，也不修正两端部分失败。 |
| `W-005` 认证 | [auth](../../../src/core/auth.ts#L222-L301)：以内部 `LoginSession` 汇集回调监听和中止控制器，`login` 装配句柄，`completeLogin` 处理换令牌到收尾，两个取消入口共用释放动作；删除 pending 状态中无人读取的 `done` 字段，句柄的 `done` 不变。 | PKCE、OAuth 回调、落盘、错误与已有取消时序不改；后续阶段才引入跨会话的提交保护。 |
| `W-005` 传输 | [http-client](../../../src/core/transport/http-client.ts#L98-L184)：通用 fetch 和私有 POST 共用 `fetchUntilHeaders` 的 controller、计时与清理，私有 POST 保留原错误分类，通用 fetch 保留原拒绝值。 | 请求方法、头、代理、请求正文及 `Response` 契约不变；计时范围仍是原实现，未提前改变流式总时限或正文取消语义。 |
| `W-005` 宿主适配 | [adapter](../../../src/dsh/adapter.ts#L81-L91) 区分错误响应读取和重试判定；[stream](../../../src/dsh/adapter.ts#L325-L432) 将端点回退移到内部 `requestStreamResponse`，保留重试条件、分类、次数与选路。 | 不改公共路由、默认关闭的动态 getter、输出映射、已有回退/重放边界或 quota 行为；不把这次提取当作 Phase 3 的并发/重试修复。 |

## 3. 本候选验证

环境：Windows x64，Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`。使用本地依赖的临时副本做编译和测试，不覆盖原工作区的 `lib/` 和 `node_modules/`；未下载依赖。

| 检查 | 实际结果 |
|---|---|
| `W-004` 测试先行：`node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | 更新实现前对行为基线运行：165 通过、0 失败/跳过，退出 0。 |
| 隔离副本分别运行 `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`tsc -p tsconfig.json` | 均退出 0。比较基线和新构建的 30 个 `.d.ts`，通过 TypeScript AST 去除 `private` 声明及附属注释后，无公共声明差异。首次逐行比较误把私有方法注释计入，调整为 AST 比较后通过，未为此改源码。 |
| 新构建后跑上述 `node --test` | 18 个文件、165 项全部通过，0 失败/跳过/取消/TODO，退出 0；含四层依赖守卫、既有回放和局部修复回归。只用合成数据、内存与回环，不访问 Google。采用沙箱可用的无子进程测试隔离，不冒称跑过默认 CI runner。 |
| 隔离副本 `node scripts/release-check.mjs --tag v0.2.0` + `npm pack --offline --ignore-scripts --pack-destination archive` | 版本身份通过。先完成真实编译，再跳过 prepack 的重复编译，实际生成 133 项的 `.tgz`（193526 字节）；用 npm 的 tar 读取文件条目，入口 JS/声明、客户端、patch、locale、详情和文档均在，无任务/缓存/依赖开发目录。SHA256 `691a16fe0e4912a33e8a72bd2b60a200df5727a9099e25f003707ce57bce2a04`；临时包已清理，未安装或发布。不把它作为最终候选分发验收。 |
| Git 范围及交接 | `git diff --check` 通过；无 staged 改动。审阅重叠的 adapter 源码/测试 hunk，保留原有默认关闭动态选项和复测用例；其它既有实现未被写入。 |

## 4. 回滚和后续审批

只反向应用本阶段四个实现文件的增量，不整文件恢复至 HEAD（适配器包含已归档但未提交的改动）；新增测试可以留作基线。没有持久数据迁移，故不需要也不应回滚用户文件。若要重现阶段候选，请先根据指纹和审批范围核对工作区；打包产物在临时目录内，不能把现有工作区旧生成物当作候选。

- `W-006` 以后均未开始。审计列出的双写部分失败、取消所有权、超时/重放、配额状态等缺陷未关闭，见 [审计债务](AUDIT-001.md#3-确认的债务和防御性验证)。本阶段未批准任何产品行为改变。README 等用户文档的静态测试数仍是历史数，留到计划中的 `W-011` 统一处理。
- 尚未验证默认进程隔离的完整 `npm run verify`、最低 Node、跨平台矩阵、真实 DSH 安装/升级及 Google；需要按 [方案验收门禁](PLAN-001.md#5-交付门禁与人工验证) 绑定最终候选重验。独立审查、最终验收、集成和发布均未发生。