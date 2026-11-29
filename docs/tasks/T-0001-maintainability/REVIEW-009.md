# T-0001 · REVIEW-009 · 第三批交付独立复审

**结论：未通过。** A2 正文总预算、B1 取消优先、E1 `models` 端到端预算以及既有 R-004/R-008/R-010 回归均通过；但 **D2 dump 边界**未真正满足：首条 dump 记录超过上限时仍被完整写入，文件可以显著超过 `maxBytes`，且既有超限文件不会在该分支修正为 0600。其余门禁与实包均通过。

2026-11-29（UTC+08:00）。审查者未参与本轮实现。候选以代码身份为准；工作区未提交。

## 1. 候选与核对

- 唯一登记工作区，`main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9`，暂存区为空。按 [PROGRESS](PROGRESS.md#证据快照) 算法独立重算：
  - `src/`、`tests/`、`client.js` 的 29 个差异路径：`6052c7c0680c48410edea68e32cc9a343b2e8edc`；
  - 含文档的 64 个差异路径（本报告新增前）：`31bacd9bd551c163329d89e1be0f2aa86ceede28`。
- 隔离副本逐文件 SHA-256 与工作区一致；源码、测试、打包均在隔离副本执行。实施过程中 `IMPLEMENTATION-006`/`PROGRESS` 有文档更新，已同步到最终副本；代码身份未变。
- 本轮只读业务与台账；独立夹具和变异只在隔离副本内，恢复后重新构建。没有访问真实 Google/凭据、没有安装、提交或发布。

## 2. A2 · 通过

独立构造：

- 长流先交付一帧，随后不再发送字节；在 `requestTimeoutMs: 40` 下，输出保留为 `Hello`，块正常结束，最终 `finish.kind = 'max-tokens'`，没有错误终态。
- 完全无输出的挂起流在 30ms 预算下拒绝为 `TIMEOUT`，`error.cause` 保留 `TIMEOUT` 且 `detail = 'total-budget'`。

**负对照**：在隔离编译产物中去掉 `deadlineAt` 传递，同一截断用例超时转红（测试超时，退出 1）；恢复后重新构建通过。`requestTimeoutMs` 从本次 HTTP 尝试开始计算，仍在既有 R-004 取消时序内。

## 3. B1 · 通过

响应状态 401、错误正文读取挂起，5ms 后取消：独立夹具得到 `ABORTED`，而不是 `AUTH`，且没有额外的重试/刷新。未取消的 401/429 仍按原分类（全量 adapter/adapter-cancellation 用例通过）。

**负对照**：把错误正文读取恢复为宽松吞错（取消不再进入 `ABORTED` 分支）后，同一用例得到 `AUTH`，转红（退出 1）；恢复后通过。

## 4. D2 · 未通过（R-012，P2）

[dump 实现](../../../src/dsh/adapter.ts#L317-L337) 只在 `stat` 已有文件后、且 `existingSize + lineBytes > maxBytes` 时跳过写入；**文件不存在时**无条件写第一条记录，没有检查 `Buffer.byteLength(line)`，因此第一条记录可以超过配置上限：

- 独立夹具以 `dumpMaxBytes: 64` 产生一条 718 字节的 envelope：文件实际 **718 B > 64 B**，只有 1 行；首条超限记录没有上限告警。候选自身的 [dump 测试](../../../tests/adapter.test.mjs#L1026-L1052) 只断言行数为 1，没有断言文件大小。
- 默认上限 8 MiB 时，首条带内联图片/大工具参数的 envelope 同样可以超过上限；这不是仅测试配置才有的路径。
- 同一分支的权限路径也不完整：`chmod(0o600)` 只在成功 `appendFile` 后执行；已有文件超过上限时直接跳过写入，也不会 `chmod`。在 POSIX 上，旧的全局可读 dump 文件仅被警告而保持原权限。Windows 沙箱无法独立验证 POSIX mode，但代码路径明确。
- 建议：无论文件是否存在，都按 `lineBytes` 判断上限（或拒绝/截断该条），并在启用时对既有文件先修正权限；新增断言至少覆盖 `stat.size <= maxBytes` 和“既有超限文件权限仍被修正”。

**负对照**：在隔离编译产物去掉上限判断后，候选 dump 用例行数从 1 变为 2，转红（退出 1）；说明现有断言能检测“持续追加”，但检测不到“首条超限”。

## 5. E1 · 通过

- 冷凭据：`getCredential` 在预算内不返回，`getAvailabilityReport` 约 56ms 后返回 `fallback-snapshot`，没有等待客户端 25s。
- 共享刷新：真实 `AuthManager` + 过期凭据，等待者超时离开后释放共享刷新，最终存储中的 access token 正常更新为 `ya29.new`；未被本次等待中止。
- 预算扣减：凭据等待 500ms 后，单端点 `probeTimeoutMs: 2000` 的总等待实测约 2011ms；探测使用扣除后的剩余预算，而不是再拿完整 2s。
- 现有 catalog/regression 用例随全量通过。

## 6. 回归与门禁

环境：Windows x64、Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`；隔离副本、离线 npm、合成数据／本机回环。

| 检查 | 结果 |
|---|---|
| `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`clean.mjs` + `tsc -p tsconfig.json` | 均退出 0。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | **218/218 通过**，0 失败/取消/跳过/TODO。 |
| `tests/adapter-cancellation.test.mjs`（R-004 取消时序） | **14/14 通过**。 |
| `tests/transport.test.mjs`（关闭/在途/读取故障） | **23/23 通过**。 |
| `npm run verify` | 退出 **0**，类型检查、构建和 218 项测试全部通过。 |
| `npm pack --offline`（执行 prepack） | **141 项、204511 字节**，SHA-256 `02d09a7b11898461f60e3a48edde879ae3d13600f5c5a01416632ec1eb92337b`；与交接一致。 |
| `release-check --archive-dir`；checksum 生成与 `--verify` | 均退出 0；无 `spawn EPERM`。 |
| 解包入口 | 包名导入 `apply` 可加载、旧别名相同；`lib/core/{credential-file,login-listener}.js` 均以 `ERR_PACKAGE_PATH_NOT_EXPORTED` 拒绝；任务、源码、测试、脚本、依赖目录均不在包内。 |

## 7. 结论与边界

- **未通过**：A2、B1、E1 与回归门禁通过；D2/R-012 阻断，dump 不是硬上限，且既有超限文件的权限修正不完整。
- C 流内 AUTH 重放维持现状，符合本次范围。
- 真实 DSH 安装/升级/回滚、Google 上游、跨平台 CI 未执行；本报告不构成发布授权，也不替代实施者将在隔离 profile 进行的人工安装证据。

本报告只新增审查记录，不修改源码、测试、台账、状态或历史报告。