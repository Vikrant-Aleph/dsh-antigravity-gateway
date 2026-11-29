# T-0001 · IMPLEMENTATION-005 · W-009 交付（账号快照与 5h 严格家族）

2026-11-29 · 自检通过，待独立复审。适用 [PLAN-001 W-009](PLAN-001.md#L51) 与 [REPORT-001 §4](REPORT-001.md#4-未交付项与条件) 中此前暂缓的两项；不改变 RPC 字段、凭据格式或线缆协议。

## 1. 候选与范围

- 工作区 `D:\project\dsh-antigravity-gateway`，`main @ 0228d1a` 加未提交改动；29 个非文档差异路径摘要 `888d15ea40fba5affa74864617b8ef0f354e660c`，含文档 62 个路径。未暂存、未提交。
- 本增量只动 `client.js`、`src/protocol/catalog-parser.ts` 与对应测试/文档；后端 RPC、凭据与传输未改。此前 [IMPLEMENTATION-004](IMPLEMENTATION-004.md) 的结论与 [REVIEW-006](REVIEW-006.md) 仍然有效，本报告不覆盖它们。

## 2. 决定与实现

用户 2026-11-29 明确两项语义：**(b) 始终显示当前账号的数据；(c) 严格家族——只有一个明确属于其他家族的 5h 池时，该模型的徽标必须显示 `5h | --`。**

### 2.1 (c) 严格家族

- [catalog-parser.ts](../../../src/protocol/catalog-parser.ts#L271-L300)：删除“全报告唯一 5h 桶”回退，只接受所属家族分组的桶；保留“模型自身 `remainingFraction`”作为 `window: 'model'` 的独立回退（它不是家族池，供后端报告使用）。
- [client.js](../../../client.js#L596-L620)：徽标同样的严格匹配；匹配不到即返回 `null`，渲染 `5h | --`。
- 覆盖用例：异族唯一池、未标注唯一池、匹配家族且真实 0%、已知家族优先于其他家族。

### 2.2 (b) 当前账号数据

- [client.js](../../../client.js#L622-L700)：`sharedQuotaState` 新增 `epoch` / `inflightEpoch`。
  - 切号、登出、导入、强制刷新都会 `advanceQuotaEpoch()`；旧代次响应在 `.then` 中直接丢弃。
  - 响应携带的 `activeAccount.id` 与当前活动账号不一致时同样不发布。
  - 活动账号变化（状态轮询发现）会立即 `clearSharedQuota()` 并重新拉取，绝不短暂显示旧账号数字。
  - 普通的并发去重只在同一代次内复用 in-flight，避免把切号前的请求当成本次结果。
- [client.js](../../../client.js#L946-L980)：模型页不再自行写本地报表；只有共享状态实际接受的那份值才会镜像到本地，错误时统一走共享清理，消除两条互不一致的发布路径。

## 3. 验证

| 检查 | 结果 |
|---|---|
| 类型检查（TS + client.js）、`clean.mjs` + 构建 | 退出 0 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | **213 项全部通过**，0 失败/取消/跳过/TODO |
| 新增用例 | 严格家族（异族/未标注/0%）；强制刷新逆序（旧慢结果不覆盖新结果）；`AUTH` 清空后旧成功响应不得复活；异账号响应不发布；首次状态揭示不同账号时清除已发布报表（R-011）。既有 5h、RPC、注销与挂起相关用例保持通过 |
| `npm run verify` | 退出 0 |
| `scripts/release-check.mjs --tag v0.2.0`、`npm pack --offline`、checksum 生成与 `--verify` | 退出 0；归档 141 项、201514 字节，SHA-256 `3c1018eb93aa9c17bc6956bcea18fde747d9b24aafa8d680626028526a5a3737`；解包入口 `apply` 可加载，两个内部路径仍不导出 |
| `git diff --check HEAD` | 通过；无暂存 |

边界：约束全部用合成数据；未访问真实 Google、未读真实凭据、未做真实 DSH 安装或跨平台 CI。

## 3.1 审查后修订 REVIEW-007 R-011

[REVIEW-007](REVIEW-007.md) 其余项通过，指出一个 P2：客户端先拿到账号 A 的额度、之后才首次得知活动账号是 B 时，旧报表没有被清除。修复在 [AccountPanel.load](../../../client.js#L770-L790)：状态更新后同时比较**已发布报表的 `activeAccount.id`** 与 `nextId`，不一致即清空并重拉；新增用例覆盖“预热报表先于首次状态”。负对照：把该比较改回 `false`，用例转红。

## 4. 兼容、回滚与复审

- 兼容：RPC 请求/响应字段不变；`selectQuotaForModel` 仍是纯函数，删除的是唯一桶回退这一行为；后端模型自身配额回退保留。
- 行为变化：唯一未标注 5h 池不再作为全局兜底（按用户决定）；跨账号旧数据不再显示。
- 回滚：两处改动相互独立——恢复唯一桶回退只需还原两处匹配逻辑；恢复旧发布行为需还原 `epoch` 与模型页镜像，但会重新引入旧账号覆盖。没有数据迁移。
- 复审建议：核对两处严格家族匹配、代次推进点（切号/登出/导入/强制刷新）、`activeAccount.id` 不一致的丢弃路径，以及模型页不再旁路写入；复跑 213 项与实包。可新增 `REVIEW-007.md`。