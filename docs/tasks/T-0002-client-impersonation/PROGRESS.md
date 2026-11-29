# PROGRESS · T-0002 网络协议行为与客户端指纹伪装

- **当前状态**：`ARCHIVED`（2026-11-30，维护者确认剩余未验证项可接受后归档；目录冻结）
- 工作区：`D:\project\dsh-antigravity-gateway`（`main`，基线 `e6948e2`）
- 需求与验收口径：[TASK.md](TASK.md)
- 实施报告：[IMPLEMENTATION-001.md](IMPLEMENTATION-001.md)
- 独立审查：[REVIEW-001.md](REVIEW-001.md)（有条件通过）→ [REVIEW-002.md](REVIEW-002.md)（**通过**）
- 审查处置：[FIXES.md](FIXES.md)

## 时间线

| 日期 | 阶段 | 记录 |
|---|---|---|
| 2026-11-30 | 实施 | 协议头序 + 可选 wreq TLS 指纹 + 回退 + 配置/文档/测试；235 tests 通过 |
| 2026-11-30 | UA 跟进（方案 A） | 固定值 1.5.8 → 1.5.19（`cl=1031513713`），官方 1.5.19 产物静态核对；235 tests 通过 |
| 2026-11-30 | 独立审查 Round 1 | [REVIEW-001.md](REVIEW-001.md)：有条件通过，R-001（P2）、R-003（发布条件）、R-002/R-004/R-005/R-006/R-007（P3） |
| 2026-11-30 | 审查修复 | [FIXES.md](FIXES.md)：R-001～R-007 全部处置；**237 tests / 237 pass / 0 skip** |
| 2026-11-30 | 复审 Round 2 | [REVIEW-002.md](REVIEW-002.md)：**通过**；仅 R-008/R-009 两项 P3 文档精度，已修正 |
| 2026-11-30 | 本地提交 | `c02742f` `feat(transport): align CLI wire shape and optional TLS fingerprint`（20 文件）；`2201400` `docs(task): record T-0002 review pass and local commit`（7 文件）；未推送 |
| 2026-11-30 | 归档 | 维护者确认剩余未验证项可接受；目录冻结，本文件不再续写 |

## 验证记录（最近一次）

```sh
npm run typecheck     # PASS（ts + client）
npm run build         # PASS
npm run test:only     # PASS：237 tests / 237 pass / 0 fail / 0 skipped
npm run verify        # PASS（上述组合）
```

补充核对：

- `node --test tests/transport-fingerprint.test.mjs tests/tls-fingerprint.test.mjs` → 11/11 通过（含 R-001 慢速流、R-004 中止回归）。
- `EXPECT_WREQ=1 node --test tests/tls-fingerprint.test.mjs` → 通过（本机已装 wreq-js 3.3.0）。
- `git diff --check` → 干净；`package-lock.json` 根 `optionalDependencies.wreq-js = "~3.3.0"`。

## 未决项（归档时保留，不阻断交付）

1. UA 1.5.19 对本账号模型目录的影响：未实测（未授权发起真实 Google 调用）。
2. 官方 1.5.20 未跟进：updater manifest 无 `cl`；静态扫描可提取（1.5.19 已演示），但需维护者决定版本策略。
3. 真实 HTTP CONNECT 代理下的 wreq TLS 端到端：未验证。
4. CI 实跑（Node 20/22/24 × Ubuntu/Windows，含 `EXPECT_WREQ=1` job）：未触发；未推送。
5. 审查：Round 2 已通过（REVIEW-002），无待办审查项。

## 归档

本任务于 2026-11-30 归档，目录冻结。上述未决项由维护者确认可接受；如后续要处理（UA 跟进、目录实测、代理端到端、CI 观察），在 [任务索引](../INDEX.md) 另立新任务。
