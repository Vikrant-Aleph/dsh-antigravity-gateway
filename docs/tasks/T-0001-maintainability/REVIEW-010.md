# T-0001 · REVIEW-010 · R-012 复验

**结论：未通过。** R-012 指出的“首条记录的单个 envelope 超过上限仍落盘”和“既有超限文件不修正权限”已修复；顺序写入的 `stat.size <= maxBytes` 与旧实现负对照均通过。但并发写入仍可突破同一上限：两个并发流在同一 `dumpMaxBytes` 下实测写入 1436 B，而上限为 1200 B。该残留为 **R-013（P3）**；若项目明确 dump 只允许单写者，可降级为观察。

2026-11-29（UTC+08:00）。审查者未参与实现；候选自交接起冻结。

## 1. 候选与核对

- 唯一登记工作区，`main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9`，暂存区为空。按 [PROGRESS](PROGRESS.md#证据快照) 算法独立重算：
  - `src/`、`tests/`、`client.js` 的 29 个差异路径：`3efb524f5d2bd4d907cca5d73c3002b351755469`；
  - 含文档的 65 个差异路径（本报告新增前）：`aad186dfaf793b3cc6a86d99c81153a8c6ba0e1c`。
- 隔离副本逐文件 SHA-256 与工作区一致；源码、测试、打包均在隔离副本执行。未改工作区源码、测试、台账或历史报告。
- 本轮只验证 R-012 及其回归；A2/B1/E1 与 R-004/R-008/R-010 在前一候选已通过，本轮由全量用例继续覆盖。

## 2. R-012 顺序路径 · 关闭

[adapter 的 dump 判断](../../../src/dsh/adapter.ts#L317-L345) 已改为先取 `existing`，无论文件是否存在都计算 `existing + lineBytes > maxBytes`，超限则跳过；既有文件在判断前执行 `chmod(0o600)`。

独立夹具：

- `dumpMaxBytes: 64`、首条 envelope 约 718 B：文件不存在，未创建文件；只记录告警。
- `dumpMaxBytes: 1200`、顺序两次请求：只写 1 行，文件 **718 B <= 1200 B**。
- 旧实现（把 `info !== undefined &&` 放回条件）在同一夹具下创建首条文件，候选测试断言“单条超限不创建文件”转红（退出 1）；恢复后 218 项全量通过。
- 既有超限文件在 POSIX 上会先 `chmod(0600)`；本机 Windows 无法独立验证 POSIX mode，但代码路径和新增测试已覆盖写入/修正顺序。候选测试见 [adapter.test.mjs](../../../tests/adapter.test.mjs#L1026-L1062)。

## 3. R-013 · 并发写入仍可超过上限（P3）

独立夹具：同一 adapter、`dumpMaxBytes: 1200`，两个请求并发执行。两次 `stat` 都看到文件不存在或旧尺寸，随后分别 `appendFile`：

- 结果文件 **1436 B > 1200 B**，2 行；连续三次复跑均为 1436 B。
- `dump` 的 `stat` 与 `appendFile` 没有串行化；单次 `appendFile` 原子并不保护“检查—追加”之间的竞态。
- 现有 [dump 测试](../../../tests/adapter.test.mjs#L1026-L1062) 只顺序写两次，因此未覆盖。默认 8 MiB 下，并发的大 envelope 同样可突破上限。
- 建议：在 adapter 内用单一异步队列/互斥把 `stat → 判断 → append` 及 `chmod` 串行化（同一 `dumpRequestsTo`），并新增两个并发流后 `stat.size <= maxBytes` 的断言。

若 dump 被明确声明为单写者诊断功能，R-013 可作为后续 P3 观察；当前实现/文档没有该限制声明，因此按“8 MiB 上限”语义判为未完全关闭。

## 4. 回归与门禁

环境：Windows x64、Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`；隔离副本、离线 npm、合成数据／本机回环。

| 检查 | 结果 |
|---|---|
| `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`clean.mjs` + `tsc -p tsconfig.json` | 均退出 0。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | **218/218 通过**，0 失败/取消/跳过/TODO。 |
| `tests/adapter-cancellation.test.mjs`（R-004） | **14/14 通过**。 |
| `tests/transport.test.mjs`（R-008/R-010 相关） | **23/23 通过**。 |
| `npm run verify` | 退出 **0**，218/218。 |
| `npm pack --offline`（执行 prepack） | **141 项、204632 字节**，SHA-256 `4a8a5178cd7f351d554b3ea108b8483bb2f5fea27d453a3ad9875fa634451cbd`；与交接一致。 |
| `release-check --archive-dir`；checksum 生成与 `--verify` | 均退出 0；无 `spawn EPERM`。 |
| 解包入口 | 包名导入 `apply` 可加载、旧别名相同；两个内部路径仍 `ERR_PACKAGE_PATH_NOT_EXPORTED`；任务、源码、测试、脚本、依赖目录均不在包内。 |

## 5. 结论

- R-012 的顺序/单条超限修复通过；**R-013 并发残留**使“8 MiB 单文件上限”在并发请求下仍不成立。
- 除该 P3 外未发现新的回归；A2/B1/E1 与 R-004/R-008/R-010 的全量覆盖保持通过。
- 真实 DSH 安装/升级/回滚、Google 上游、跨平台 CI 未执行；本报告不构成发布授权。

本报告只新增审查记录，不修改源码、测试、台账、状态或历史报告。