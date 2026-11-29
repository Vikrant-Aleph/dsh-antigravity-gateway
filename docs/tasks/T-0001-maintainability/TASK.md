# T-0001 · 维护性与稳定性专项

- **状态**：`ARCHIVED`（2026-11-29 维护者完成 Google 上游实测与真实 GUI/主题验证后同意归档）。三批交付均通过独立复审：[REVIEW-006](REVIEW-006.md) `W-006`～`W-011`、[REVIEW-008](REVIEW-008.md) `W-009`、[REVIEW-009](REVIEW-009.md) A2/B1/E1、[REVIEW-011](REVIEW-011.md) D2/R-013。唯一保留的现状是流内 `AUTH` 重放（决定 C）。
- **已确认决定**（用户 2026-11-29）：正文总预算耗尽 **A2** 保留已产出内容并正常结束；错误正文读取期间的取消 **B1** 优先；流内 `AUTH` 重放维持现状；dump **D2** 有界且 0600；`models` **E1** 端到端预算。真实 DSH 安装/覆盖升级/回滚、CI 推送与发布均已执行。
- **规格**：[SPEC-001](SPEC-001.md)（本次原始需求）。审计与行为矩阵：[AUDIT-001](AUDIT-001.md)。动态进度和验证：[PROGRESS](PROGRESS.md)。
- **有效实施方案**：[PLAN-001](PLAN-001.md#3-文件对照与分段任务)，对 `W-004`～`W-011` 生效；`W-009` 与剩余子项随后按用户决定补齐，见 [IMPLEMENTATION-005](IMPLEMENTATION-005.md) / [IMPLEMENTATION-006](IMPLEMENTATION-006.md)。
- **已交付代码**：`main @ cc2e823` 及后续归档提交，已发布为 **v0.2.2**（`v0.2.1` 因 Node 20/22 兼容问题被取代，Release 保留）。实施报告：[IMPLEMENTATION-006](IMPLEMENTATION-006.md)、[IMPLEMENTATION-005](IMPLEMENTATION-005.md)、[IMPLEMENTATION-004](IMPLEMENTATION-004.md)；001–003 只对应各自历史候选。
- **审查与台账**：[REVIEW-011](REVIEW-011.md) 对最终候选判定通过；更早审查只绑定各自历史候选。[FIXES](FIXES.md) 维护全部 ID 状态（R-001～R-013 与 D-001～D-010 均已按相应结论处置），[REPORT-001](REPORT-001.md) 记录验收、人工验证与发布状态。
- **范围**：保留现行四层和产品契约，针对凭据/取消、流/重试和账号配额状态降低维护成本。历史四层重构与 [5h/自动轮切局部任务](../../../TASK.md) 各自独立记录。
- **归档后**：本目录冻结，不再续写；新需求按 [任务索引](../INDEX.md) 另立任务。