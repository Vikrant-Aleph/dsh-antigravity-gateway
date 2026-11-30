# dsh-antigravity-gateway

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-antigravity-gateway"><img src="https://img.shields.io/npm/v/dsh-antigravity-gateway?logo=npm" alt="npm 版本"></a>
  <a href="https://dshfind.com/zh/plugins/Vikrant-Aleph/dsh-antigravity-gateway?ref=badge"><img src="https://dshfind.com/api/badge/Vikrant-Aleph/dsh-antigravity-gateway?lang=zh" alt="DSH Find"></a>
  <a href="https://www.npmjs.com/package/dsh-antigravity-gateway"><img src="https://img.shields.io/npm/dt/dsh-antigravity-gateway?logo=npm&amp;label=Downloads" alt="npm 总下载量"></a>
  <a href="https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/stargazers"><img src="https://img.shields.io/github/stars/Vikrant-Aleph/dsh-antigravity-gateway?logo=github" alt="GitHub 星标"></a>
  <a href="https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/commits/main"><img src="https://img.shields.io/github/last-commit/Vikrant-Aleph/dsh-antigravity-gateway" alt="最近提交"></a>
  <a href="https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/blob/main/LICENSE"><img src="https://img.shields.io/github/license/Vikrant-Aleph/dsh-antigravity-gateway" alt="许可证"></a>
  <a href="https://www.npmjs.com/package/dsh-antigravity-gateway"><img src="https://img.shields.io/node/v/dsh-antigravity-gateway?logo=node.js" alt="Node.js 版本要求"></a>
</p>

中文 | [English](README.us.md)

在 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 里使用
Google Antigravity 的模型：Claude、Gemini、GPT-OSS。自带 Google OAuth 登录，
不需要安装 Antigravity IDE 或 CLI。

**设计特点**：模型目录以**每个账号自己的实时返回**为准（服务器按计划/区域
返回不同目录），不做客户端退役拦截——你的账号在 Antigravity 里能用什么，
这里就提供什么。与 `dsh-antigravity-auth` 可共存，设置页一键登录/导入。

> **非官方、实验性、仅限个人使用。** Google 不支持第三方 Antigravity 登录
> 工具，账号可能被限制或封禁。使用前请阅读
> [Google FAQ](https://antigravity.google/docs/faq/) 和
> [附加条款](https://antigravity.google/terms)。私有端点可能随时变更或停止
> 服务，不要用于生产负载。

## 功能

<!-- 第一列的 &#8288; 是零宽不换行符，避免 GitHub 把中文标题拆成多行。 -->

| 能力 | 简介 |
|---|---|
| 模&#8288;型&#8288;接&#8288;入 | 通过模型选择器中的 `Antigravity Gateway`（路由名 `antigravity-gateway`）接入当前账号可用的 Claude、Gemini、GPT 系列模型，自动过滤当前账号计划不可用模型 |
| 思&#8288;考&#8288;档&#8288;位&#8288;控&#8288;制 | 按账号实时目录提供多级思考档位/预算选择，计划未解锁模型会在设置页标明上游限制原因 |
| 账&#8288;号&#8288;与&#8288;额&#8288;度&#8288;查&#8288;看 | 在「设置 → Antigravity Gateway」管理多账号、查看配额进度条与重置倒计时，或使用 `/agw status · accounts · switch · login · cancel · logout · import · models · refresh` |
| 聊&#8288;天&#8288;框&#8288;额&#8288;度&#8288;提&#8288;示 | 选中本插件模型时，模型名左侧显示简略 5h 额度（如 `5h \| 87%`），悬停查看完整分组配额 |
| 多&#8288;账&#8288;号&#8288;自&#8288;动&#8288;切&#8288;换 | 某账号额度耗尽时可切换至可用备用账号并保留原所选模型（`autoSwitchAccount: false` 默认关闭；开启自动轮切可能存在封号风险） |
| 诊&#8288;断&#8288;日&#8288;志 | 通过 `antigravity_gateway_log` 工具（read/stat/level/clear）或设置页日志面板查看，有界、脱敏、轮转 |
| 图&#8288;片&#8288;输&#8288;入 | 会话图片附件以 `inlineData` 发送（可配置单图字节上限） |
| 客&#8288;户&#8288;端&#8288;伪&#8288;装 | 私有请求默认使用 `wreq-js`；无法加载或初始化时自动回退到 Node TLS，也可设 `tlsFingerprint: false` 手动关闭 |

与 `dsh-antigravity-auth` **可共存**：provider 路由名不同，互不冲突；
`/agw import` 还能显式复用它的已登录账号（只读，不改动它的存储）。

## 快速开始

### 1. 环境要求

- 可用的 DSH 安装（开发基线：DSH `0.2.2-rc.5`，Desktop profile）。
- Node.js `>=20.18.1`。
- 有 Antigravity 访问权限的 Google 账号（可用模型随账号计划不同）。
- 登录需要 Host 本机能打开浏览器，OAuth 回调占用 `127.0.0.1:51121`
  （与 Antigravity CLI 注册的回调一致，可用 `oauthPort` 配置）。

### 2. 安装

**方式一：在 DSH 中直接在线安装（推荐，已发布至 npm）**

在 DSH 界面的 **Plugins → Add plugin**（中文界面为 **插件 → 添加插件**）中直接输入包名 `dsh-antigravity-gateway` 安装；或通过命令行安装：

```sh
dsh plugin --profile desktop add dsh-antigravity-gateway
```

**方式二：在 DSH 中通过 Agent 安装**

直接在 DSH 对话中告诉 Agent（例如：「请安装 `dsh-antigravity-gateway` 插件」），Agent 会调用内置的 `plugin_manager` 工具自动完成在线安装（按对话提示确认授权即可）。

**方式三：从 GitHub Release 离线包安装**

从 GitHub Release 下载 tgz 后（或在 **Plugins → Add plugin** 选择本地压缩包/目录）：

```sh
dsh plugin --profile desktop add ./dsh-antigravity-gateway-0.3.0.tgz
```

**方式四：从源码安装**

```sh
git clone https://github.com/Vikrant-Aleph/dsh-antigravity-gateway.git
cd dsh-antigravity-gateway
npm ci
npm run build
dsh plugin --profile desktop add .
```

安装后按提示重启 Host 并刷新页面。插件列表里应出现「Antigravity Gateway」。

### 3. 登录

**设置页（推荐）**：打开 **设置 → Antigravity Gateway**，在「账号」tab 点
**使用 Google 登录**，浏览器完成授权后卡片自动变为已登录。同一页还能：
从 antigravity-auth 一键导入账号、退出登录、查看「模型」tab 的账号实时
目录、在「诊断日志」tab 读/清日志。

已经装过 `dsh-antigravity-auth` 并登录的话，点 **从 antigravity-auth 导入**
即可（只读它的 auth.json，随后自行刷新令牌）。

浏览器没自动打开时，卡片上附有授权链接，手动点开即可
（URL 不含密钥，PKCE verifier 只留在 Host 内存）。

也可以用命令登录：

```text
/agw login     # 打开浏览器完成 Google 授权，然后 /agw status 查看结果
/agw import    # 显式导入 dsh-antigravity-auth 的当前账号
```

### 4. 选模型

模型选择器里选 `Antigravity Gateway` 下的模型，例如
`claude-sonnet-5-5`。`/agw models` 列出当前账号实际可用的目录。

## 命令

```text
/agw status         # 登录状态、多账号数、凭据后端、项目 id、令牌过期时间（默认动作）
/agw accounts       # 列出全部已登录账号及当前激活标记
/agw switch <目标>  # 按序号、邮箱或 id 切换当前激活账号
/agw login          # 启动 Google OAuth（PKCE S256 + 环回回调）
/agw cancel         # 取消进行中的登录
/agw logout [all]   # 移除当前账号凭据（加 all 移除全部账号）
/agw import         # 从 dsh-antigravity-auth 导入账号到账号列表
/agw models         # 检测并列出账号可用/不可用模型、计划等级与剩余配额
/agw refresh        # 强制重新探测上游目录与配额
```

`/antigravity-gateway` 是 `/agw` 的全名别名。

## 配置

插件行 id 为 `dsh-antigravity-gateway`。常用字段（完整 schema 见
[TECHNICAL.md](TECHNICAL.md) §6）：

```yaml
- id: dsh-antigravity-gateway
  config:
    providers: [antigravity-gateway]   # 路由名，避免与其他插件冲突
    extraModels: []                   # 强制展示的固定模型 id
    promptCompatibility: true         # 改写触发 429 的 harness 身份句
    autoSwitchAccount: false          # 额度耗尽时自动切至备用账号（默认关闭，开启可能触发封号风险）
    imageInput: true                  # 图片附件 inlineData 输入
    proxyUrl: ''                      # 显式 HTTP 代理；空则读 HTTPS_PROXY 等
    useSystemProxy: true              # 无 env 时读 Windows 系统代理
    tlsFingerprint: true              # 默认开启；设为 false 则使用 Node TLS
    logLevel: info                    # debug|info|warn|error|off
    oauthPort: 51121
```

代理：私有请求与 OAuth 令牌交换按 `proxyUrl` 配置 → `HTTPS_PROXY →
https_proxy → ALL_PROXY → all_proxy` → **Windows 系统代理**（注册表
ProxyServer，5 分钟缓存，`useSystemProxy: false` 可关）的顺序取用，
`NO_PROXY` 优先；仅支持 `http://` 代理 URL 经 CONNECT 隧道 HTTPS。
GUI 启动的 Host 不会继承 shell 的代理环境变量，系统代理自动检测让插件与
浏览器/IDE 走同一路由。网络排查可参考 dsh-antigravity-auth README 的
代理方案说明。

## 客户端伪装

插件按官方 CLI 的抓包形状发请求，目标是"行为上尽量像真客户端"，不承诺、
也不能保证绕过任何检测：

- **请求头**：私有端点固定发送 `Host`、`User-Agent`、`Content-Length`、
  `Authorization`、`Content-Type`、`Accept-Encoding: gzip`，顺序与大小写按
  agy 1.5.18/1.5.19 抓包；不发 `Accept`、`Connection`、client hints 或
  tracing 头。旧实现用 undici `fetch` 会自动追加 `accept-language`、
  `sec-fetch-mode` 等浏览器头，本插件已改用 undici 的低层请求 API 避免
  这类多余头。
- **回退路径**：未安装可选依赖、原生绑定不可用或设了 `tlsFingerprint: false`
  时，`Host`/`Connection`/`Content-Length` 由 Node/undici 写入，顺序与抓包
  不完全一致且会多一个 `Connection`；应用层的头集合不变（详见 TECHNICAL §2.1）。
- **HTTP 形态**：HTTP/1.1、`Content-Length` 定长正文、请求体不压缩、
  响应按 gzip 解码。
- **TLS 指纹（默认开启）**：`tlsFingerprint` 默认为 `true`，无需手动开启。
  [`wreq-js`](https://github.com/sqdshguy/wreq-js) 是可选**依赖**：npm/pnpm 默认会尝试安装，
  但安装失败不影响插件安装。如果依赖未安装、原生绑定无法加载，或 TLS 传输无法初始化，
  插件会记录一次回退日志并自动改用 Node TLS。若 `wreq-js` 已初始化，但请求时遇到连接等问题，
  不会因此自动切换到 Node TLS；可在插件配置中设 `tlsFingerprint: false` 手动切换。
- **已知差异**（如实记录，不宣称逐字节复刻）：BoringSSL 把 TLS 1.3 套件排在
  cipher 列表最前（Go 放在最后）、`signature_algorithms_cert` 扩展无法模拟、
  `psk_key_exchange_modes` 总会多出、两个 hybrid 曲线组与 PSS-PSS 签名算法
  不受支持，因此 **JA3 与 JA4_c 与官方不同**。完整对照与测量方法见
  [TECHNICAL.md](TECHNICAL.md) §2.4。

此功能不改变第三方登录的账号风险，账号仍可能被限制或封禁。

## 诊断日志

- 位置：默认 `~/.dsh/logs/dsh-antigravity-gateway/`；Host 进程设置了
  `DSH_PROFILE_DIR` 时在 `<profile>/logs/dsh-antigravity-gateway/`（或 `logDir` 配置）。
- 有界：单文件 ≤ `logMaxBytes`（默认 512 KiB），最多 `logMaxFiles` 个轮转文件，
  超限时最旧的先删。
- 脱敏：配置密钥、`Bearer …`、Google 访问/刷新令牌形状一律替换；
  只记录元数据（模型、状态码、耗时、token 数），**不记录消息内容**。
- 读取：agent 工具 `antigravity_gateway_log`（read/stat/level/clear），
  或 RPC `/api/antigravity-gateway-logs/*`。
- 请求级明细在 `debug` 级；成功请求摘要在 `info` 级；失败在 `warn` 级。
- `dumpRequestsTo` 可把完整请求 envelope 落盘供协议调试——默认关闭，
  内容含会话文本，用完即删。

## 开发

```sh
npm ci
npm run typecheck   # 覆盖 src/**/*.ts 与 client.js
npm run build
npm test            # 先构建再运行全部离线测试，不访问 Google
npm run verify      # typecheck + build + 全部离线测试
```

测试覆盖：模型路由解析（wire 枚举与档位预算）、工具 schema 清洗、请求 envelope 与
标签形状、SSE 解析、OAuth 流程、日志边界与脱敏、可用性与配额解析（含禁用模型
过滤与缓存兜底）、并发原子写盘、并行同名工具调用、四层架构单向依赖守卫、
`client.js` 加载与 RPC 契约一致性，以及对本机假端点的端到端适配器流（文本/
工具调用/401 刷新重放/404 诊断/429/503 容量退避/上下文溢出/历史签名回放）。
更多开发规范与安全策略见 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [SECURITY.md](SECURITY.md)。

### 发布流程

推送版本标签即自动发布：

```sh
# 1. 更新 package.json 版本与 CHANGELOG.md 对应小节
# 2. 提交并打标签
git tag v0.1.1
git push origin main v0.1.1
```

`release.yml` 会校验标签/版本/CHANGELOG 一致 → `npm ci` → 构建 + 离线测试 →
打包并校验归档内容 → SHA256 校验和 → 创建 GitHub Release（说明取自
CHANGELOG 对应小节，附 tgz 与 SHA256SUMS）。已存在的 Release 不会被覆盖。
CI（`ci.yml`）在每次 push/PR 时跑 Node 20/22/24 × Ubuntu/Windows 矩阵。

## 已知限制

- 设置页需要 Host 的 WebServer 绑定 `127.0.0.1`（Desktop 默认即是）；
  其他绑定下账号操作按安全策略关闭（与 dsh-antigravity-auth 一致）。
- 只做文本输出；图片生成、搜索 grounding、视频理解不在本插件范围
  （可继续用 dsh-antigravity-auth 的对应能力）。
- `wreq-js` 的 JA3 和 JA4_c 仍与官方客户端不同，详见[技术设计 §2.4](TECHNICAL.md)。
  User-Agent 固定为 CLI 1.5.19 的 consumer 抓包值（`cl=1031513713`）；官方已发布 1.5.20，但其 updater
  manifest 不含构建号，故未跟进；UA 版本对本账号目录的影响也未实测。
- 模型可用性与限额以账号后端为准；固定快照中的限额为社区抓包观测值，
  非官方公布值。

## 文档

- [技术设计](TECHNICAL.md) · [Technical design (English)](TECHNICAL.us.md)
- [更新日志](CHANGELOG.md) · [GitHub Releases](https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/releases)
- [问题反馈](https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/issues)
  （附插件/DSH 版本、平台、错误码或 HTTP 状态；**不要**附凭据、授权 URL、
  令牌或完整流量抓包）

## 许可

[MIT](LICENSE)
