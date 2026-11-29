# T-0001 · IMPLEMENTATION-004 · Phase 3–4 交付

2026-11-29 · 实施者自检通过，待独立复审。适用 [PLAN-001](PLAN-001.md#3-文件对照与分段任务) 的 `W-006`～`W-011` 与本候选，不等于 Phase 5 最终验收、集成或发布。

## 1. 候选与历史报告

- 工作区 `D:\project\dsh-antigravity-gateway`，`main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9` 加未提交改动。`src/`、`tests/`、`client.js` 共 29 个差异路径摘要 `eaa520e6b7a24bc588ef38cffa212827d99abb4b`；含文档共 58 个路径。算法见 [PROGRESS](PROGRESS.md#证据快照)。未暂存、未提交。
- 本报告最初绑定 `ee63e4ad…`；[REVIEW-004](REVIEW-004.md#L7-L31) 判定该快照未通过（R-006～R-010），[REVIEW-005](REVIEW-005.md) 判定 `16100529…` 未通过（R-006/R-007/R-009 仍开放）。§2.1–2.3 记录三轮修订，[REVIEW-006](REVIEW-006.md) 对本指纹判定通过。§3 的数字已按修订后候选重跑。
- [IMPLEMENTATION-001](IMPLEMENTATION-001.md) `23ec954…`、[IMPLEMENTATION-002](IMPLEMENTATION-002.md) `4c29662…`、[IMPLEMENTATION-003](IMPLEMENTATION-003.md) `b511181…` 只对应各自历史候选；[REVIEW-001](REVIEW-001.md)、[REVIEW-002](REVIEW-002.md)、[REVIEW-003](REVIEW-003.md) 的结论仍绑定那些候选，不能搬到本候选。
- 本轮按用户「授权后续所有任务」执行 `W-006`～`W-011`；`W-012` 自检在本报告，`W-013` 交独立复审。真实 DSH 安装、Google 上游调用、合并与发布仍未获授权。

## 2. 实际修改

| 审计项 | 改动 | 保留的契约 |
|---|---|---|
| D-001 凭据双写 | [credentials](../../../src/core/credentials.ts#L208-L262)：读取与写入共用写锁，镜像迁移只在服务记录为空时进行；写先落镜像、再写宿主，宿主写失败如实报错且不删除既有记录；删除核对服务记录（含不可解析记录）是否真的消失，未确认时报错。 | 同一宿主键、v1/v2 形状、原子写、0600、服务优先与文件回退；不迁移数据、不远程撤销。 |
| D-002 登录取消 | [auth](../../../src/core/auth.ts#L222-L320)：pending 槽在流程启动前登记，落盘前校验会话仍持有且未中止；`finally` 只在仍持有时清理，旧会话不会清掉新会话状态。 | PKCE、回调校验、取消/超时语义与句柄形状不变。 |
| D-003 超时/错误 | [oauth](../../../src/core/oauth.ts#L114-L140) 令牌正文改为限长读取并用 30s 截止；[auth](../../../src/core/auth.ts#L484-L500) userinfo 同样限长+15s；[sse](../../../src/core/transport/sse.ts#L89-L112) 读帧失败归类 `TRANSPORT`，只有空闲超时才 `TIMEOUT`；[assembler](../../../src/dsh/stream-assembler.ts#L101-L106) 以 `[DONE]` 终止。 | 请求尝试总数、重试上限、取消分类不变。**未做**：`requestTimeoutMs` 覆盖整个正文、错误正文读取传播 `ABORTED`（见 §5）。 |
| D-004 重放 | [adapter](../../../src/dsh/adapter.ts#L184-L262)：切换偏好改为在决定切换时读取；CAS 被拒且活动账号未变时放弃切换，不再退化为无条件切号。 | 一次强刷、容量退避、输出后不重放、原模型/档位保持。 |
| D-006 偏好持久化 | [account-service](../../../src/dsh/account-service.ts#L102-L215)：写盘结果回传；关闭时先保证运行时关闭再报未持久化，开启失败不启用也不报成功。 | 原布尔字段与原失败 envelope；已保存的合法值仍优先。 |
| D-008 生命周期 | [transport](../../../src/core/transport/http-client.ts#L92-L115)：`close()` 置关闭位、中止在途 controller，关闭后拒绝新请求；[index](../../../src/index.ts#L97-L105) 增加插件级 `AbortController`，预热目录随卸载取消。 | 单个等待者取消不影响共享任务；不断言宿主注册是否泄漏。 |
| D-009 诊断 | [logger](../../../src/core/logger.ts#L241-L262)：`maxFiles: 1` 只保留活动文件（不再产生读不到的 `.1` 或在 Windows 上重命名失败）；[数据](../../../src/core/logger.ts#L218-L232) 的 BigInt/循环引用记为 `[unserializable]` 而非抛错。 | 日志轮转有界、脱敏与 `dumpRequestsTo` 语义不变（dump 未改）。 |
| D-010 门禁 | [commands](../../../src/dsh/commands.ts#L37-L47)：访问策略可传 getter 并按次求值；[release-check](../../../scripts/release-check.mjs#L49-L80)：必需项补 `lib/index.d.ts` 与 `docs/DETAIL.md`，禁止 `docs/tasks/`；[CI](../../../.github/workflows/ci.yml#L24-L32) 增加 Node 20 通道；README 双语去掉写死的测试数；[AGENTS](../../../AGENTS.md#L50-L68) 增加任务索引与凭据/传输约束。 | 发布目标、权限、依赖列表与包版本不变。 |

## 2.1 审查后修订（REVIEW-004）

| 发现 | 修订 |
|---|---|
| R-006 退出/迁移可复活、无条件删除并发授权、把“存在但无法解析”当成缺失 | [凭据](../../../src/core/credentials.ts#L208-L250)引入 `credentialGeneration`：迁移在写入回调里复核代数，登出后不再回灌；迁移只在记录**确实不存在**时填写，无法解析的既有记录保持原样，也不再向调用方报告旧授权。[persist](../../../src/core/credentials.ts#L476-L494) 不再删除既有记录，写服务失败一律抛 `TRANSPORT`；[删除核对](../../../src/core/credentials.ts#L414-L474) 区分“缺失 / 可识别 / 存在但无法解析”，后两者都按未确认处理，并在可行时用原始 payload 恢复镜像。 |
| R-007 绑定期取消无效；持久化前等待期仍可提交 | [auth](../../../src/core/auth.ts#L222-L262) 在绑定前登记 `pendingBinding`，绑定期间取消会中止并丢弃监听；[凭据](../../../src/core/credentials.ts#L305-L330) `addAccount` 接受 `commitGuard`，在完成读取与排队后、任何写入之前复核会话归属与取消信号。 |
| R-008 卸载不停止已返回响应头的正文；目录可在卸载后发布 | [传输](../../../src/core/transport/http-client.ts#L95-L130) 保留有界 controller 集合，`close()` 用 `destroy()` 立即断开套接字（本机回环实测：挂起正文的读取被拒绝，`close()` 约 2ms 返回）；[入口](../../../src/index.ts#L121-L125) 在 `onUpdated` 增加生命周期门槛，卸载后不再 `replace` 或 emit。 |
| R-009 关闭偏好后仍提交切换；提示文案不实 | [适配器](../../../src/dsh/adapter.ts#L196-L240) 在列表/状态等异步读取之后、CAS 提交之前重新检查偏好与取消信号；[账号服务](../../../src/dsh/account-service.ts#L205-L226) 的失败消息按当前实际状态措辞。 |
| R-010 用错误文案识别空闲超时 | [SSE](../../../src/core/transport/sse.ts#L148-L186) 的计时器改为抛 `GatewayError(..., 'TIMEOUT')`，归类只认类型，普通读故障一律 `TRANSPORT` 并保留 `cause`。 |

## 2.2 第二轮审查后修订

| 发现 | 修订 |
|---|---|
| R-006 删除进行中开始的迁移仍能回灌；不可解析记录仍回退旧镜像 | [凭据](../../../src/core/credentials.ts#L208-L256)：删除**成功结束**时再次递增 `credentialGeneration`，删除进行中启动的迁移因此失效；服务记录存在但无法解析时不再返回文件镜像，而是拒绝猜测（`undefined` + warn），避免用另一份授权冒充当前账号。 |
| R-007 真实回环下绑定期取消不结束 login Promise | [OAuth 回调服务器](../../../src/core/oauth.ts#L221-L300)：绑定完成前取消/超时会同时拒绝监听 Promise（不再只关闭 server），`login()` 能立即以 `ABORTED` 结束。 |
| R-008 并发请求多于上限时最早一个无法被卸载中止 | [传输](../../../src/core/transport/http-client.ts#L95-L175)：改用单个共享 `shutdown` 信号，与每个请求的计时信号 `AbortSignal.any` 组合；`close()` 中止共享信号并 `destroy()` 连接池，不再依赖有界 controller 集合。 |
| R-009 进入存储锁后的 CAS 仍会写入 | [存储](../../../src/core/credentials.ts#L350-L366) `switchAccountIfCurrent` 接受 `guard`，在取得写锁后与写入前各复核一次；[认证](../../../src/core/auth.ts#L358-L366) 与 [适配器](../../../src/dsh/adapter.ts#L224-L240) 把运行时偏好与取消信号作为 guard 传入。 |

## 2.3 第三轮审查后修订（REVIEW-005）

| 发现 | 修订 |
|---|---|
| R-006 迁移决定与实际提交之间仍可跨越登出 | [凭据](../../../src/core/credentials.ts#L210-L262)：`readVault` 与所有写入共用同一把写锁，迁移（含宿主提交）不再与删除交错；删除进行中排队的读取在删除完成后重新观察，镜像已删则不再迁移。SDK 没有 compare-and-delete，因此不再采用“先读再删”的补偿方案。[并发可解析赢家](../../../src/core/credentials.ts#L236-L248)按服务优先返回；迁移回调里才出现、且无法解析的记录返回 `undefined`，不回退旧镜像。 |
| R-007 提交开始后仍报“已取消” | [认证](../../../src/core/auth.ts#L282-L300)：开始写凭据前设置 `session.committing`，此后 `cancelLogin()` 返回 `false`，句柄的 `cancel()` 不再中止；登录如实以成功或失败结算，不回滚已开始的持久化。 |
| R-009 CAS 被拒后的恢复/重放未复检 | [适配器](../../../src/dsh/adapter.ts#L196-L250)：统一 `stillAllowed()`（偏好 + 取消 + 是否已输出），在跟随并发人工切号的分支和每次返回“可继续”之前复检。 |

## 3. 验证

环境：Windows x64、Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`。构建、测试与打包在隔离副本执行，离线 npm、关闭更新提醒、临时 profile；不读取用户凭据、不访问 Google。

| 检查 | 结果 |
|---|---|
| `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`clean.mjs` + `tsc -p tsconfig.json` | 分别退出 0。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'`（新构建） | **211 项全部通过**，0 失败/取消/跳过/TODO；含审查后新增的迁移/登出串行、迁移回调内不可解析赢家、提交期取消、CAS 后恢复复检等用例。 |
| 负对照（临时副本，一次只破坏一处） | 移除迁移代数护栏、绑定期占位、`commitGuard`、切换前复检、`readVault` 的写锁、提交点判定、恢复分支复检后，对应用例均转红（退出 1）。 |
| 本机回环卸载与取消 | 真实 `AgyTransport` 请求 127.0.0.1 的 SSE，读到一帧、触发 dispatcher 淘汰后挂起：`close()` 约 1–2ms 返回，后续读取被拒绝。真实回环 listener 上 `login()` 后立即取消：1ms 内以 `ABORTED` 结束。 |
| `npm run verify`（默认测试隔离，本沙箱） | 类型检查与构建完成，测试子进程无法启动（沙箱禁止捕获 piped stdio）；未记作通过，需在支持子进程的 runner 复跑。 |
| `scripts/release-check.mjs --tag v0.2.0`、`npm pack --offline`、checksum 生成与 `--verify` | 退出 0；实际归档 141 项、199933 字节，SHA-256 `e7c2f70b6c8fe4efb843a09768a3982dc80e26e638008c45b0b9a49c7f3cf86a`。 |
| 归档内容与入口 | 必需文件齐全；无任务文档、源码树、测试、脚本、依赖或缓存。解包并在宿主依赖就绪时导入：`apply` 可加载、旧别名相同，`lib/core/{credential-file,login-listener}.js` 均以 `ERR_PACKAGE_PATH_NOT_EXPORTED` 拒绝。带 `--archive-dir` 的脚本仍因 `spawnSync tar EPERM` 未通过；白名单由 npm 的 tar 模块独立核对。 |

## 4. 兼容与回滚

凭据仍写同一服务键与镜像文件，读取兼容 v1/v2，失败语义只在**无法确认**时从“静默成功”改为报错；配置字段与 RPC 路径/信封未变；`/agw` 仍接受字符串模式的 `accountMode`，新增 getter 是可选项。回滚按子系统反向应用：凭据语义、传输/流、适配器切换、偏好写盘、日志、命令与门禁相互独立，没有数据迁移，不需要回滚用户文件。若回到旧代码，凭据部分失败会重新变成静默成功；这一点必须写进回滚说明。

## 5. 未完成项与原因

| 项 | 状态与理由 |
|---|---|
| `requestTimeoutMs` 覆盖正文（D-003 剩余） | 需要包装 `Response` 的 body，实测会让已复审通过的 R-004 取消时序回退（4 项红）。已撤回，留作独立设计+行为变更审批，不在本轮偷改。 |
| 错误正文读取不吞 `ABORTED`（D-003 剩余） | 同上，会改变已批准的取消分类；需配套新测试与复审。 |
| 流内 `AUTH` 重放、未标识唯一 `5h` 桶（Q3）、`dumpRequestsTo` 边界（Q5） | 无可靠上游证据或产品决定，维持现状；见 [方案待确认](PLAN-001.md#4-兼容失败恢复和风险)。 |
| `W-009` 账号/配额快照一致性与前端 epoch（D-005/D-007）、`W-010` 的端到端预算 | 依赖 Q3 与 UI 发布权重构，属较大行为变更，本轮未实施，保留为后续任务。 |
| 真实 DSH 安装/升级、Google 上游、跨平台 CI、洁净 `npm ci` | 未获授权或环境不可用，未执行。 |

## 6. 复审范围建议

优先核对：凭据退出与并发迁移的交错、不可解析记录的处置、写入失败不再删并发记录；绑定期与持久化前取消；卸载中止已返回响应头的挂起正文且目录不再发布；关闭偏好后在异步等待结束前不切号；SSE 归类只认类型。随后复跑 204 项、默认门禁（在支持的 runner）、实际归档与入口导入。`W-009` 与正文总超时不在本候选内，不应据其验收。