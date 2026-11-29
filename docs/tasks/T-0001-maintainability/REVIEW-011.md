# T-0001 · REVIEW-011 · R-013 复验

**结论：通过。** R-013 的同一 adapter 并发 dump 竞态已关闭：检查与写入由 promise 队列串行化，两个并发流在 `dumpMaxBytes: 1200` 下只写 1 行、文件 718 B；队列失败后下一次写入仍正常。D2 顺序上限、单条超限不创建文件、既有文件权限修正路径与全量回归均通过。

2026-11-29（UTC+08:00）。审查者未参与实现；候选自交接起冻结。

## 1. 候选与核对

- 唯一登记工作区，`main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9`，暂存区为空。按 [PROGRESS](PROGRESS.md#证据快照) 算法独立重算：
  - `src/`、`tests/`、`client.js` 的 29 个差异路径：`9b375889037bf87470fd9481c4b6df180da7e7f8`；
  - 含文档的 66 个差异路径（本报告新增前）：`0a5524a7cb2431f6dbe6f1db133a765df3a93af1`。
- 隔离副本逐文件 SHA-256 与工作区一致；源码、测试、打包均在隔离副本执行。未修改工作区源码、测试、台账或历史报告。
- 本轮只验证 R-013 与 D2 回归；A2/B1/E1 与 R-004/R-008/R-010 由全量用例继续覆盖。

## 2. R-013 · 关闭

[writeDump](../../../src/dsh/adapter.ts#L178-L208) 将每次 dump 的 `stat → 上限判断 → chmod/appendFile` 放入单一 `dumpQueue`；队列尾在成功或失败后都继续可用，流调用 `await writeDump(...)` 后再发请求。

独立夹具（同一 adapter，`dumpMaxBytes: 1200`）：

- 两个并发请求：文件 **718 B**、**1 行**，`stat.size <= 1200`；连续三次复跑一致。
- 单条 718 B > 64 B 上限：不创建文件。
- 顺序两次请求：718 B、1 行，不超过 1200 B。
- 队列失败恢复：先让 dump 路径成为目录使第一次写入失败，随后移除目录并用同一 adapter 再写一次；第二次成功产生 718 B 文件，证明队列入队后的失败不会阻塞后续写入。

**负对照**：把隔离编译产物的 `this.dumpQueue.then(...)` 改回 `Promise.resolve().then(...)`（去掉串行化）后，同一并发用例报 `concurrent writes must stay under the cap`，转红（退出 1）；恢复后 218 项全绿。

POSIX mode 无法在本机 Windows 沙箱独立复验；代码在判断上限前对已存在文件执行 `chmod(0o600)`，候选测试在非 Windows 平台继续断言 mode。该修复按代码路径和现有测试视为通过。

## 3. D2 回归

- 顺序上限、单条超限不创建文件、并发共享上限均按上述独立夹具通过。
- 既有超限文件先 `chmod` 再判断是否写入；该顺序覆盖了上一轮指出的权限分支。
- dump 启用告警与默认关闭行为未改；默认值仍为 8 MiB、默认不配置路径。

## 4. 门禁与回归

环境：Windows x64、Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`；隔离副本、离线 npm、合成数据／本机回环。

| 检查 | 结果 |
|---|---|
| `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`clean.mjs` + `tsc -p tsconfig.json` | 均退出 0。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | **218/218 通过**，0 失败/取消/跳过/TODO。 |
| `npm run verify` | 退出 **0**，218/218。 |
| `npm pack --offline`（执行 prepack） | **141 项、204925 字节**，SHA-256 `ade6a725618b08c1eac3ccd568765d350c15cfd5db4c495ec52adcd629e06d11`；与交接一致。 |
| `release-check --archive-dir`；checksum 生成与 `--verify` | 均退出 0；无 `spawn EPERM`。 |
| 解包入口 | 包名导入 `apply` 可加载、旧别名相同；两个内部路径仍 `ERR_PACKAGE_PATH_NOT_EXPORTED`；任务、源码、测试、脚本、依赖目录均不在包内。 |

## 5. 结论与边界

- R-013 关闭；D2 的顺序、单条、并发与队列失败路径通过，未发现新的代码回归。
- 队列串行化是 adapter 实例级；本插件只创建一个 adapter，符合当前交付形态。多 adapter 共享同一 dump 路径不在本候选的调用形态内。
- 真实 DSH 安装/升级/回滚、Google 上游、跨平台 CI 未执行；本报告不构成发布授权。

本报告只新增审查记录，不修改源码、测试、台账、状态或历史报告。