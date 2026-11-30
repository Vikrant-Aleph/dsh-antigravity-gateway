# README：TLS 默认值与额度示例

- **目标**：解释 `wreq-js` 是可选依赖，但 `tlsFingerprint` 默认开启；修正功能表里被截断的 5h 额度示例。
- **改动**：[中文 README](../../README.md) 和 [英文 README](../../README.us.md) 同步说明：依赖无法加载或传输无法初始化时自动回退到 Node TLS；初始化后遇到连接问题可设 `tlsFingerprint: false` 手动切换。转义额度示例中的 `|`，使悬停说明留在同一单元格。未修改运行时代码或已归档记录。
- **验证**：用 `npm exec --yes --package=markdown-it@14.1.1 -- markdown-it <README>` 渲染两份 README，确认 `5h | 87%` 与悬停说明完整显示在同一单元格。`git diff --check` 和 `node scripts/release-check.mjs --tag v0.3.0` 通过。
- **功能表列宽**：GitHub 自动分配列宽，中文短标题允许在汉字间换行，右侧长说明容易挤窄左列。中文功能表的第一列加入零宽不换行符（`&#8288;`），保留表格和可见文案，不依赖自定义 CSS。用 `markdown-it` 渲染后在本地以 Edge 无头模式（`--window-size=1232,900`）对照，左列从 110 px 增至 139 px，8 个标题均为单行；未在 GitHub 页面实测。
- **推送前验证**：`npm run verify` 通过（237 项通过，0 项失败，0 项跳过）。本次仅提交文档，不修改版本、标签、GitHub Release 或发布产物。
