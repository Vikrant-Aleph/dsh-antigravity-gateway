# 局部任务记录：5h 恒定额度展示与自动轮切默认关闭（TASK）

> **工作区路径**：`D:\project\dsh-antigravity-gateway`（分支 `main` @ `0228d1a` 上未提交工作区改动；不同分支或 worktree 间不自动共享本未提交记录，交接时仅在当前工作区直接可见）  
> **记录时间**：2026-11-28 19:33 +08:00  
> **状态**：`ARCHIVED`（2026-11-28 用户确认此局部修复已完成并同意归档）。[REVIEW-02.md](docs/refactoring/REVIEW-02.md) 及 `R3-001` 补测记录保留；本次归档不新增独立复审结论。归档仅更新记录，代码仍未提交、未推送、未发版。

## 1. 修改目标
1. **模型名旁额度指示器恒定显示 5h 额度**：排查并修复此前将 `5h` 配额组余量与单模型 `remainingFraction`（上游在每周额度更低时可能返回每周余量）取 `Math.min(...)` 导致偶尔显示每周额度的缺陷；统一改为严格只读取所属分组的 `5h` 桶（无 5h 分组时显示 `5h | --`）。
2. **账号自动轮切默认关闭并增加封号风险提示**：将 `autoSwitchAccount` 默认值在 `Config`、服务层、适配器与前端状态判定中统一改为 `false`，并在设置页「账号」tab 开关下增加一行醒目的风险提示，说明自动轮切账号可能导致封号。

## 2. 实际修改内容及影响范围
- **[src/protocol/catalog-parser.ts](src/protocol/catalog-parser.ts)**：`selectQuotaForModel` 命中所属 `5h` bucket 时直接返回 `matchedBucket.remainingFraction`，不再与 `modelDetail.remainingFraction` 取 `Math.min`。
- **[client.js](client.js)**：
  - `selectCompactQuota` 命中 `5h` bucket 时直接返回 `matched.remainingFraction`，取消 `Math.min` 与单模型回退；`ComposerQuotaBadge` 固定使用 `5h | ${pct}%` / `5h | --`。
  - `AccountPanel` 将 `autoSwitchOn` 判定改为 `!!(status && status.autoSwitchAccount === true)`，并新增中/英文 `autoSwitchWarning`（`.agw-setting-warn` 琥珀色提示行）展示于自动切换开关说明下方。
- **[src/dsh/config.ts](src/dsh/config.ts)**、**[src/dsh/account-service.ts](src/dsh/account-service.ts)**、**[src/dsh/adapter.ts](src/dsh/adapter.ts)**：将 `autoSwitchAccount` 默认值统一由 `true` 改为 `false`（已存在 `preferences.json` 的用户仍保留既有持久化选择，未受破坏）。
- **[tests/catalog.test.mjs](tests/catalog.test.mjs)**、**[tests/index.test.mjs](tests/index.test.mjs)**、**[tests/account-service.test.mjs](tests/account-service.test.mjs)**、**[tests/adapter.test.mjs](tests/adapter.test.mjs)**、**[tests/client-contract.test.mjs](tests/client-contract.test.mjs)**：同步默认值为 `false` 并新增「低每周/单模型值不拉低 5h 额度」「无 5h 池显示 `5h | --`」「界面渲染 `autoSwitchWarning` 风险提示」及「省略 `autoSwitchAccount`/`getAutoSwitchAccount` 时 `Adapter` 默认不切号（`R3-001`）」回归断言。
- **[README.md](README.md)**、**[README.us.md](README.us.md)**、**[TECHNICAL.md](TECHNICAL.md)**、**[TECHNICAL.us.md](TECHNICAL.us.md)**、**[CHANGELOG.md](CHANGELOG.md)**：在 `## [Unreleased]` 与配置/功能说明同步上述默认值、风险提示及 `5h` 语义。

## 3. 验证结果（2026-11-28 实测）
- `npm run verify`（含 `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`npm run build`、`node --test "tests/*.test.mjs"`）：**退出码 `0`**，18 个测试文件 / **161 项离线测试全部通过**。
- `npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.0 --archive-dir .`：**退出码 `0`**（产出 133 文件 `.tgz`，`release-check: v0.2.0 identity verified`，`TASK.md` 未进入发行产物，临时 `.tgz` 已清理）。

## 4. 未解决问题与必要风险说明
- **真机环境未执行**：真实 DSH Desktop 与 Google 上游返回「5h 高于 weekly」场景及设置页提示文案在亮/暗主题下的视觉呈现尚未在宿主桌面端实机重验。
- **既有配置文件兼容说明**：若本地已有先前写入 `{ "autoSwitchAccount": true }` 的 `preferences.json` 文件，升级后仍会尊重用户历史保存值；全新环境或删除 `preferences.json` 后均严格默认关闭（`false`）。
- **工作区边界**：本次与前序待提交修改均位于当前工作区未提交状态，尚未执行 `git commit`、`git push` 或发版。
