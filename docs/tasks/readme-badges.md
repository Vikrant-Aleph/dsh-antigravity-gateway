# README 徽章

- **目标**：参考 OpenCode Bridge，在项目 README 标题下方增加一行居中的徽章。
- **改动**：[中文 README](../../README.md#L3) 和[英文 README](../../README.us.md#L3) 各新增七个链接徽章：npm 版本、DSH Find、npm 总下载量、GitHub 星标、最近提交、许可证和 Node.js 版本要求。仅 DSH Find 的插件页和徽章按文档语言切换。
- **验证**：`npm exec --yes --package=markdown-it@14.1.1 -- markdown-it <README>` 验证每份文档渲染出七个链接徽章。八个不同的徽章图片地址均返回 HTTP 200 和 SVG；中英文 DSH Find 插件页均返回 HTTP 200。`git diff --check` 与 `node scripts/release-check.mjs --tag v0.3.0` 通过。
- **推送前验证**：`npm run verify` 通过（237 项通过，无失败或跳过）。
- **边界**：徽章数据由 Shields.io 和 DSH Find 提供，可能受缓存或服务可用性影响。仅改文档，不变更插件版本、标签或发布产物。
