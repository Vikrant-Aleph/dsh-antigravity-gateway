# T-0001 · REVIEW-006 · Phase 3–4 第三轮独立复审

**结论：通过。** R-006、R-007、R-009 已关闭；R-008、R-010 维持关闭；未发现代码回归或新的 P1/P2 阻断。另有一项**非阻断交付文档更正**：`IMPLEMENTATION-004 §1` 与 `FIXES` 第 35 行仍写旧候选 `e901a047…`／57 个路径，实际候选与 `TASK` 为 `eaa520e6…`／58 个路径；`IMPLEMENTATION-004 §3` 的实包数字与本次复跑完全一致，应在最终归档前一并同步该指纹。以下结论只绑定本报告 §1 的候选。

2026-11-29（UTC+08:00）。审查者未参与本轮实现。

## 1. 候选与核对方法

- 唯一登记工作区，`main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9`，暂存区为空，工作区未提交改动。按 [PROGRESS](PROGRESS.md#证据快照) 的逐文件 SHA-256＋路径排序＋`git hash-object --stdin` 算法独立重算：
  - `src/`、`tests/`、`client.js` 的 29 个差异路径：`eaa520e6b7a24bc588ef38cffa212827d99abb4b`；
  - 含文档的全部 58 个差异路径（新增本报告前）：`89a41e83c7858b439fcc45aad4ce1afdf3a1fb78`。
- 隔离副本逐路径核对：29 条差异路径和全部 58 条路径的内容 SHA-256 与工作区一致；对包白名单涉及的未修改文件（`LICENSE`、`docs/DETAIL.md`、`locale/*.json`、`icon.svg`、`cordis.patch.yml` 等）也逐字节核对后再构建。未沿用 `16100529…`、`e901a047…` 或其他历史快照的结论。
- 本轮只读业务源码和台账；没有修改 HEAD、暂存区、源码、测试、状态或历史报告。新增的独立合成夹具与变异均在隔离副本内，结束后已还原并重新构建。

## 2. 逐项结论

### R-006 · 关闭（P1）

[readVault](../../../src/core/credentials.ts#L208-L211) 与全部写路径共用 `withWriteLock`；迁移的宿主提交在 [loadVault](../../../src/core/credentials.ts#L214-L261) 内完成；[删除](../../../src/core/credentials.ts#L424-L467) 也在同一锁内。独立夹具结果：

- **删除进行中开始读取**：暂停宿主 `deleteRecord`，随后启动 `readVault()`。放行删除并提交后，真实宿主记录为 0、镜像文件不存在、读取返回 `undefined`，迁移 `modifyRecord` 调用次数为 **0**。读取没有在删除完成前回灌旧授权。
- **迁移已开始时删除**：暂停迁移的宿主写入，启动 `delete()`；50ms 内宿主 `deleteRecord` 调用次数为 **0**，证明删除在等锁；放行迁移后读取返回旧授权，随后删除仍把宿主和镜像都清空。
- **初读空、mutate 时才出现可解析赢家**：返回服务记录中的并发赢家，宿主记录保持该赢家，`hostWrites=0`，没有用文件镜像覆盖。
- **同类不可解析赢家**：`readVault()` 返回 `undefined`，宿主记录保持原样且 `hostWrites=0`，没有回退上一账户的文件镜像。
- **负对照**：仅把隔离编译产物的 `readVault()` 从 `withWriteLock(() => loadVault())` 改成直接 `loadVault()`，第一项由绿转红（退出 1，`modifyCalls` 为 1）；恢复后重新构建通过。

### R-007 · 关闭（P1）

[提交点](../../../src/core/auth.ts#L298-L308) 在调用 `store.addAccount` 之前设置；[cancelLogin](../../../src/core/auth.ts#L337-L356) 在 `committing` 后返回 `false`；[句柄 cancel](../../../src/core/auth.ts#L268-L271) 在 `committing` 后不再 abort。独立夹具在真实 `CredentialStore` 的宿主 `modifyRecord` 入口暂停，此时镜像已写、宿主记录仍为空：

- `auth.cancelLogin()` 返回 **false**；
- `handle.cancel()` 后传入的 AbortSignal 仍为未中止；
- 放行宿主写入后 `handle.done` 正常结算出 `acct:…`，真实宿主记录出现，`auth.status().loggedIn === true`，再次 `cancelLogin()` 仍为 false。

提交点之前的取消、绑定中取消和旧会话清理由既有用例继续覆盖，全量通过。**负对照**：仅移除 `pendingLogin.committing` 的取消分支后，上述夹具在 `cancelLogin()` 处得到 `true` 而非 `false`（退出 1）；恢复并重建后通过。

### R-009 · 关闭（P2）

[适配器](../../../src/dsh/adapter.ts#L196-L247) 的 `stillAllowed()` 同时检查运行时偏好、取消和是否已输出，并在列表/状态读取、CAS 提交前后、CAS 被拒后的第二次状态读取以及最终放行前复检；并发人工切号分支只通过该复检。

- 独立夹具：429（A）→ CAS 返回 false → 第二次 `status()` 挂起；期间关闭偏好并人工把活动账号切到 B；放行后流以 `RATE_LIMIT` 结束，**请求数 1**，只发送过 A。没有再发第二次请求。
- **正对照**：同一夹具保持偏好开启时，人工切号到 B 后请求数为 **2**，发送序列 `[A, B]`，说明本次修复没有阻断正常跟随人工切号。
- **负对照**：仅把 CAS 被拒后分支的 `return stillAllowed()` 改回 `return true`，请求数变为 2（退出 1）；恢复后重建通过。

### R-008 · 维持关闭（P2）

- 实际 `AgyTransport` 连接 `127.0.0.1` 的打开 SSE：交付一帧后调用 `close()`，耗时约 **2ms**；同一正文的后续读取被拒绝；关闭后的新请求返回 `TRANSPORT`。
- 假宿主延迟预热期间的第二次凭据读取，卸载后放行：[生命周期门槛](../../../src/index.ts#L127-L143) 阻止 `registration.replace` 和 `llm/models-updated`，观测均为 0。**负对照**：移除该门槛后 `replace` 变为 1（退出 1），证明夹具有效；恢复后重建通过。
- 全量用例中的关闭/在途/卸载相关断言继续通过。

### R-010 · 维持关闭（P3）

普通读取故障即使文案含 `idle timeout` 仍归类 `TRANSPORT`，并保留原异常为 `cause`；真正无字节的流在 25ms 空闲阈值下得到类型化 `TIMEOUT`（实测约 29ms）。全量用例继续通过。

## 3. 独立门禁结果

环境：Windows x64、Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`；隔离副本、离线 npm、合成数据／本机回环；未访问 Google、未读取真实凭据、未安装、未提交、未发布。

| 检查 | 本次结果 |
|---|---|
| `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`clean.mjs` + `tsc -p tsconfig.json` | 均退出 0。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'`（候选基线） | **211/211 通过**，0 失败、取消、跳过或 TODO。 |
| 独立审查夹具（R-006/R-007/R-009 与正/负对照） | **7/7 通过**；与候选基线分开运行。 |
| `npm run verify`（默认隔离） | 本次沙箱实际可用并退出 **0**，类型检查、构建和 211 项测试全部通过；未复现实施报告所述 `spawn EPERM`。未用进程内结果替代默认命令。 |
| `scripts/release-check.mjs --tag v0.2.0`；带 `--archive-dir` | 分别退出 0；本次沙箱可执行 `tar`，未出现 `spawnSync tar EPERM`。 |
| 真实 `npm pack --offline`（执行 prepack）、checksum 生成与 `--verify` | 退出 0；归档 **141 项、199933 字节**，SHA-256 `e7c2f70b6c8fe4efb843a09768a3982dc80e26e638008c45b0b9a49c7f3cf86a`；`SHA256SUMS` 验证通过。与实施者报告一致。 |
| 解包入口与白名单 | 141 个包内文件与工作区逐一 SHA-256 相同；必需文件齐全，`docs/tasks/`、源码、测试、脚本、依赖、缓存均为 0；包名导入 `apply` 可加载、旧别名相同；`lib/core/{credential-file,login-listener}.js` 均以 `ERR_PACKAGE_PATH_NOT_EXPORTED` 拒绝。 |

## 4. 发现与边界

1. **文档一致性（非阻断）**：[IMPLEMENTATION-004 §1](IMPLEMENTATION-004.md#L7) 和 [FIXES 第 35 行](FIXES.md#L35) 仍写 `e901a047…`／57 个路径；按本报告实际候选应为 `eaa520e6…`／58 个路径。`IMPLEMENTATION-004 §3` 的 141/199933/`e7c2…` 与本次独立实包一致；建议在最终归档前只更正这一处指纹与路径数。
2. 本轮没有发现 R-008、R-010 的新回归，也没有发现 R-006、R-007、R-009 的新代码阻断。
3. `W-009`、正文总时限、流内 AUTH 重放、`dumpRequestsTo` 边界及其他 [已登记未交付项](IMPLEMENTATION-004.md#5-未完成项与原因) 不在本候选验收范围；本轮结果不表示已完成真实 DSH 安装、跨平台 CI、真实 Google 或发布验证。

本报告只新增审查记录，不修改源码、测试、台账、状态或历史报告，也不授权下一阶段。