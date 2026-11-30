# T-0003 · v0.3.0 发布记录

- **状态**：`RELEASED`（2026-11-30，GitHub Release 已发布；**npm 待维护者发布**）
- **发布对象**：T-0002 客户端伪装层（[任务页](../T-0002-client-impersonation/TASK.md)，已归档）
- **版本**：`0.3.0`（`package.json` / `package-lock.json` / CHANGELOG `[0.3.0]` 一致）
- **源码提交**：`83b1038` `chore(release): v0.3.0`
- **标签**：`v0.3.0`（annotated，已推送）
- **发布运行**：[GitHub Actions 46376812336](https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/actions/runs/46376812336)（success）
- **CI 运行**：[46376812259](https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/actions/runs/46376812259)（6 个矩阵 job 全部 success，含 Ubuntu + Node 24 的 `EXPECT_WREQ=1`）
- **GitHub Release**：<https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/releases/tag/v0.3.0>

## 发布产物

| 文件 | 大小 | 说明 |
|---|---|---|
| `dsh-antigravity-gateway-0.3.0.tgz` | 226,447 字节 | npm pack 产物（149 个文件），含 `lib/`、`client.js` 与白名单文档 |
| `SHA256SUMS` | 100 字节 | tgz 的 SHA-256 |

校验和（下载后重算一致）：

```text
c0e37717f9aa23755b62d6480979d6c6c9f82765d284f652d8caf4a31d47306c  dsh-antigravity-gateway-0.3.0.tgz
```

发布说明取自 [CHANGELOG.md](../../../CHANGELOG.md) 的 `0.3.0` 小节（`release-notes.mjs`），页面内容与仓库一致。

## 发布前门禁（本地）

- `npm run verify`：237 tests / 237 pass / 0 fail / 0 skip
- `npm run pack:local`：149 文件、887.6 kB
- `node scripts/release-check.mjs --tag v0.3.0` 与 `--archive-dir .`：均 `identity verified`
- 工作区干净；临时 `.tgz` 已删除

## npm 状态（待办）

- `npm view dsh-antigravity-gateway version` 仍为 **`0.2.2`**。
- 原因：`release.yml` 明确 **不发布 npm**（只创建 GitHub Release），本机 `npm whoami` 为 401。
- 维护者稍后手动发布（需要已登录的 npm 账号）：

  ```sh
  npm login
  npm run verify
  npm pack            # 确认 dsh-antigravity-gateway-0.3.0.tgz 内容
  npm publish
  npm view dsh-antigravity-gateway version   # 期望 0.3.0
  ```

- 在 npm 更新前，`dsh plugin add dsh-antigravity-gateway` 从 registry 安装到的是 0.2.2；0.3.0 可从 GitHub Release 的 tgz 安装。

## 边界与后续

- 本次发布只覆盖 GitHub Release；未合并远程分支、未部署、未发布 npm、未修改模型/凭据契约。
- 发布后的 `main` 与 `origin/main` 同步于发布提交；后续记录提交不改变标签指向。
- npm 发布完成后，可把 registry 版本与发布时间补进本文件；届时按需要再决定是否新立任务。
