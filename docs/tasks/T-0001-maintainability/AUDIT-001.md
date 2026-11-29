# T-0001 · AUDIT-001 · Phase 0/1 审计

基准：[SPEC-001](SPEC-001.md)；现场状态及复跑命令：[PROGRESS](PROGRESS.md)；实施候选方案：[PLAN-001](PLAN-001.md)。源码行号指实际审计的 `main @ 0228d1a` **加原有未提交改动**，不等同于标签包。本报告中的“确认”指控制流或契约可由源码判定，不表示已用真实服务复现。P1 优先保护数据、授权状态和请求生命周期；P2 减少日常错误和维护成本；P3 改进门禁。未发现足以据此认定的 P0。

## 1. 结论和当前架构

保留已通过上一轮验收的四层架构；维护成本来自少量跨边界的**状态所有权**，而非目录数量。优先把账号、凭据写入结果、异步任务和流结果绑定到各自的所有者，再考虑提取小函数。现有待复审的 5h/默认关闭修改不并入本任务、不重开 `R3-001`；其当前行为作为工作区基线。历史 [架构决策](../../refactoring/DECISIONS.md)、[验收](../../refactoring/REPORT.md#L21-L43)、[多账号规格](../../features/quota-multi-account/SPEC.md#L23-L37) 和 [局部修复记录](../../../TASK.md#L7-L26) 是背景证据，不是本任务实施授权。多账号规格的徽标回退条款早于局部修复；两者不同，按当前局部任务契约保护基线，不把旧条款当作真机行为。

```text
构建/宿主装配: 包入口 → index → dsh, core, shared
代码依赖:    dsh → core → protocol → shared（上层可跨过中间层向下）
外部边界:    dsh → Cordis / LLM / 通信 / 附件；core → Node fs/http、undici
浏览器:      client.js → DSH 模块加载器、设置/会话 slot、connection.fetch
                       → POST RPC envelope → AccountService / LogService
请求:        DSH Adapter → AuthManager / CredentialStore → 账号、令牌、项目
             → protocol 路由/请求 envelope → AgyTransport → SSE 字节切帧
             → protocol 事件解析 → DSH 流组装 → StreamChunk / LlmError
目录:        UI/命令/Discovery → ModelCatalog → AuthManager + 传输
              → 可用性/配额/计划纯解析 → 内存与磁盘缓存 → RPC/模型选择器
登录:        账号操作 → AuthManager → PKCE 本机回调 → 换令牌、元数据
              → 服务记录 + 文件镜像 → 激活/失效目录 → UI 轮询
```

装配依据：[入口导入和公共导出](../../../src/index.ts#L8-L59)、[实例与生命周期](../../../src/index.ts#L81-L170)、[注册与预热](../../../src/index.ts#L173-L243)、[分发与 peers](../../../package.json#L39-L122)。[AST 守卫](../../../tests/architecture.test.mjs#L75-L151) 在本轮全量测试通过：支持范围内未发现反向依赖或环；它只覆盖可解析的相对静态 import/export 加字面量动态 import，不证明运行时状态无环，也没有证明所有未来导入形式都受控。协议层的模型表、路由、会话元数据、清洗及解析各有归属：见 [模型路由](../../../src/protocol/models.ts#L248-L351)、[会话与元数据](../../../src/protocol/session-metadata.ts#L36-L90)、[Schema 清洗](../../../src/protocol/schema-sanitizer.ts#L39-L88)、[请求组装](../../../src/protocol/payload.ts#L293-L349)、[事件解析](../../../src/protocol/response.ts#L146-L193)。协议实现不是官方稳定接口；没有以静态阅读验证今日上游。

## 2. 行为基线矩阵

保留=受保护的当前可用行为；缺口=同一契约的例外，变更须批准；待验=本轮没有支持验收的实测。全套用例已运行，单元/Mock 不能替代真宿主或上游。

| ID | 场景与正常/异常结果 | 源码与现有行为证据 | 状态 |
|---|---|---|---|
| B-01 | 包与插件行 ID `dsh-antigravity-gateway`；默认路由 `antigravity-gateway`；公共入口、`Bridge*` 旧别名、`./client`、locale、图标和 patch 入口；不改 optional peers 或唯一运行时依赖 `undici`。 | [包 manifest](../../../package.json#L39-L122)、[patch](../../../cordis.patch.yml#L1-L6)、[入口测试](../../../tests/index.test.mjs) | 保留；实际安装待验 |
| B-02 | Schema 默认：daily→prod；OAuth 51121/5min；请求总预算 600s、头/idle 各 180s；目录 TTL 30s；额外模型空；prompt 兼容与图片开启，单图 10 MiB；显式代理空、允许系统代理；日志 info/512 KiB/5，路径空取默认；credentialFile 空取默认；请求 dump 未设置。当前工作区自动换号默认关闭，合法已保存布尔优先。 | [Schema](../../../src/dsh/config.ts#L9-L49)、[装配](../../../src/index.ts#L65-L124)、[偏好](../../../src/dsh/account-service.ts#L73-L119)、[入口/偏好测试](../../../tests/account-service.test.mjs#L358-L400) | 保留值；总时限有 D-003 缺口 |
| B-03 | OAuth PKCE 和 state，回调仅本机；取消、超时、绑定失败不算成功；账号导入显式且只读旧插件，允许 email 元数据降级；无凭据给登录提示，过期按账号单飞刷新，一个等待者取消不杀其他等待者。 | [OAuth](../../../src/core/oauth.ts#L203-L282)、[Auth](../../../src/core/auth.ts#L116-L209)、[Auth 测试](../../../tests/auth.test.mjs)、[OAuth 测试](../../../tests/oauth.test.mjs) | 保留；D-001/D-002，真实浏览器待验 |
| B-04 | 多账号列举、切换、单个/全登出；正常服务记录优先，旧格式可读，正常写维护文件镜像；缓存按账号，偏好使用同目录 `preferences.json`；文件缺失/不可读有明确降级路径，不将凭据写进配置。 | [存储](../../../src/core/credentials.ts#L195-L237)、[写与删](../../../src/core/credentials.ts#L355-L419)、[数据路径](../../../src/index.ts#L113-L125)、[凭据测试](../../../tests/credentials.test.mjs) | 保留正常态；部分提交 D-001/D-006 |
| B-05 | 路由/档位映射、wire 顺序/会话元数据、工具参数清洗及签名回放；图片按宿主附件能力与大小上限过滤，失败不附带空图；未知路由失败，不静默降级到其他模型。 | [请求](../../../src/dsh/adapter.ts#L161-L175)、[附件](../../../src/dsh/adapter.ts#L426-L438)、[payload 测试](../../../tests/payload.test.mjs)、[模型测试](../../../tests/models.test.mjs)、[Schema 测试](../../../tests/schema.test.mjs) | 保留；真实模型待验 |
| B-06 | 代理顺序与 `NO_PROXY` 绕行；正确 TLS 校验；HTTP/SSE 文字、思考、工具、多轮签名、usage、结束；401/403 前置刷新一次、边界内的 503 容量退避、429 不盲重试、404 目录诊断，取消与空响应有明确结果。 | [传输](../../../src/core/transport/http-client.ts#L55-L176)、[适配器](../../../src/dsh/adapter.ts#L314-L421)、[流组装](../../../src/dsh/stream-assembler.ts#L101-L225)、[transport](../../../tests/transport.test.mjs)、[adapter](../../../tests/adapter.test.mjs)、[response](../../../tests/response.test.mjs) | 保留；D-003/D-004/D-006 为例外 |
| B-07 | 账号实时目录优先；一般失败退到同账号缓存、再退到未验证快照/固定模型；目录顺序保留、过滤不可用、tier 与额度有来源；现有两端点探测预算不要回退。 | [Catalog](../../../src/core/catalog.ts#L277-L325)、[读取与探测](../../../src/core/catalog.ts#L380-L467)、[目录测试](../../../tests/catalog.test.mjs) | 保留；D-005/D-008；上游命名待验 |
| B-08 | 设置页三个 tab；模型/悬浮层可显示周配额和重置；本插件模型徽标只读所属 5h，0% 有效，无合适池用 `5h \| --`，非本插件模型隐藏；默认关闭后 429 保持账号，显式打开才按原模型/档位选择其他账号，已有存储值保留。 | [配额选择](../../../client.js#L574-L619)、[徽标](../../../client.js#L1155-L1180)、[客户端测试](../../../tests/client-contract.test.mjs)、[默认关闭直接测试](../../../tests/adapter.test.mjs#L832-L848) | 保留；异族唯一路径 D-007；主题、slot 待验 |
| B-09 | `/agw` 与 `/antigravity-gateway` 的 status/accounts/switch/login/cancel/logout/import/models/refresh；账号和日志 RPC 为 POST，维持 envelope、错误码、无 WebServer 或严格 `127.0.0.1` 的规则。Agent 日志工具是独立入口，不把日志 RPC 守卫误套到工具。 | [RPC](../../../src/dsh/rpc.ts#L13-L99)、[契约](../../../src/shared/rpc-contracts.ts)、[命令测试](../../../tests/commands.test.mjs)、[日志工具](../../../src/dsh/log-service.ts#L78-L110)、[D-002](../../refactoring/DECISIONS.md#L28-L33) | 保留设计；动态命令偏差 D-008 |
| B-10 | 默认日志为有界脱敏元数据，read/stat/level/clear；全量 dump 是显式敏感调试选项，默认关；浏览器 `apply()` 容错、样式/slot 可释放；卸载取消登录和 RPC/工具。 | [日志](../../../src/core/logger.ts#L105-L145)、[dump](../../../src/dsh/adapter.ts#L291-L311)、[装配](../../../src/index.ts#L81-L111)、[客户端契约测试](../../../tests/client-contract.test.mjs)、[日志测试](../../../tests/logger.test.mjs) | 保留；D-008/D-009；真宿主卸载待验 |
| B-11 | Windows/Ubuntu、Node 22/24 用提交锁文件、两端类型检查、Build、离线测试；包基于显式 files 清单。标签构建与 checksum 后才允许发布工作流创建 GitHub Release，已有 Release 不覆盖，不负责 npm 发布。安装/覆盖升级应保留旧数据并复用原配置。 | [CI](../../../.github/workflows/ci.yml#L19-L52)、[发布](../../../.github/workflows/release.yml#L36-L63)、[发布防覆盖](../../../.github/workflows/release.yml#L104-L134)、[历史人工清单](../../refactoring/REPORT.md#L92-L100) | 本轮类型、内存编译比对、离线测试和清单已验证；新归档/矩阵/实际安装、npm 登记状态未验 |

## 3. 确认的债务和防御性验证

以下不列实网试验或攻击复现；用内存流、临时数据、虚拟时钟和可控依赖检验状态不变量。一个 finding 对应一个可复验的影响，不因规模、风格给问题定级。

| ID / 级别 | 证据、根因与影响 | 实施验收（待批准） |
|---|---|---|
| D-001 · P1 | 账号记录/镜像双写没有一致的提交语义。[读和迁移](../../../src/core/credentials.ts#L195-L225) 在服务读异常和无有效记录时走同一迁移分支，回调不看当下的记录；[写和删](../../../src/core/credentials.ts#L374-L419) 吞一侧失败，导致另一侧可能读到旧版本或重新导入已退出账号；镜像写失败也可能在服务已提交后抛错。[RPC 层](../../../src/dsh/account-service.ts#L153-L170) 正常 resolve 即报 `loggedOut:true`。代价：误报成功后用户仍看到旧授权/账号，维护者难以判断哪端已提交。 | 伪服务与文件适配器逐侧注入失败、晚挂载与并发写；检查退出后的真实可读状态、部分成功的可见结果、缺失才允许迁移；覆盖历史 v1/v2 与仅文件场景。服务长期不挂载时如何保证防恢复，须另定，不在本轮假装可保证。 |
| D-002 · P1 | [Auth 登录](../../../src/core/auth.ts#L213-L296) 等绑定才占用 pending，旧会话 finally 不校验所有权；元数据阶段吞取消时保存前无取消/所有权校验。[OAuth](../../../src/core/oauth.ts#L221-L246) 仅在正常分支校验 state，终态校验规则不一致。代价：取消/卸载或会话交叠时错误改写状态和凭据。 | 纯状态机/替身 listener 驱动 reserve/bind/authorize/discover/persist/cancel；每个终态绑定同一 state，取消后旧完成不得更改新状态或进入新写入。已越过不可中断持久化边界的行为另行明确。 |
| D-003 · P1 | [总时限配置](../../../src/dsh/config.ts#L20-L25) 承诺覆盖 body；[传输](../../../src/core/transport/http-client.ts#L102-L121) 和 [request](../../../src/core/transport/http-client.ts#L149-L176) 在收到头后清总计时/外层监听；SSE 只有 per-read stall，OAuth 正文走直接解码（[OAuth](../../../src/core/oauth.ts#L114-L140)、[userinfo](../../../src/core/auth.ts#L469-L479)）；[SSE](../../../src/core/transport/sse.ts#L69-L109) 对读错归类粗，[HTTP 错体](../../../src/dsh/adapter.ts#L340-L350) 吞取消。代价：持续有字节也可能超过总预算，错误/资源回收难定位。 | 内存流驱动 headers/idle/总时限、调用方取消、传输失败、错误正文大小：断言分类、读锁释放、清计时器；不用真实服务或长 sleep。 |
| D-004 · P1 | [重试循环](../../../src/dsh/adapter.ts#L244-L256) 每次重读 active 且用历史 `authReplayed` 触发强刷，容量继续分支不复位（[401/503](../../../src/dsh/adapter.ts#L346-L380)）。[SSE 终止](../../../src/dsh/stream-assembler.ts#L101-L109) 的 `[DONE]` 被跳过；usage 可先产出再按 `hasEmitted` 重试，明确 AUTH replay 分支与 assembler 的错误映射不衔接（[Assembler](../../../src/dsh/stream-assembler.ts#L167-L196)、[Adapter](../../../src/dsh/adapter.ts#L393-L421)）。代价：重试换身份、重复刷新/usage、流过晚终止。 | 纯状态表加伪响应序列：401→503→成功只强刷一次且身份不变；发出任何宿主可见 chunk 后不重放；单次终止、结果不重复。`[DONE]` 和流内 401/403 的上游契约需先核实，不凭猜测开重试。 |
| D-005 · P2 | [客户端](../../../client.js#L637-L692) 清缓存没有取消提交权；账号变更后可复用旧 flight、强制请求可逆序覆盖，模型页还能单独改局部 report（[模型页](../../../client.js#L893-L926)）。[后端标签](../../../src/dsh/account-service.ts#L203-L222)、[Catalog 凭据与 tier](../../../src/core/catalog.ts#L380-L467) 分次取 active。代价：旧账号的额度/标签在切换或登出后重新显示，当前账号建议失真。 | 用延迟 Promise 验证 A/B 逆序、强制请求逆序、全登出和瞬断；标签、quota、tier 绑定单个账号快照；同账号缓存仍可降级。 |
| D-006 · P1 | [偏好](../../../src/dsh/account-service.ts#L87-L118) 写失败被吞，[setter](../../../src/dsh/account-service.ts#L193-L200) 仍报告成功，旧 `true` 可在重启后重新生效。[适配器](../../../src/dsh/adapter.ts#L177-L233) 请求开始采样开关且 CAS 失败会退回无条件切换。代价：用户关闭意图不一定生效、人工切换可能被覆盖；不是增加轮切功能的理由。 | 写失败不报持久化成功；关后未提交的切换不得开始，拒绝 CAS 不再强制切换；测试失败后重启、在途余额错误与人工切换竞争，维持默认 false/已保存合法值正常兼容，不增加可轮换场景。 |
| D-007 · P2 | [前端选择](../../../client.js#L574-L619)、[协议 helper](../../../src/protocol/catalog-parser.ts#L271-L319) 无匹配时借唯一 5h 桶，明确异族也可选；[现有夹具](../../../tests/client-contract.test.mjs#L301-L320) 用两个桶，未进该分支。代价：一个家族可看到另一个的百分比；与当前[徽标说明](../../../TECHNICAL.md#L366-L374) 不一致。 | 两端共享相同合成用例：匹配/唯一异族/0%/仅周/未知家族。待确认未标识唯一桶是否全局共享；不动 hover/周配额和纯 helper 非徽标的既有回退。 |
| D-008 · P2 | [组装](../../../src/index.ts#L90-L111) 卸载只请求关闭池/取消当前登录；[池](../../../src/core/transport/http-client.ts#L55-L96) 可在 close 后重建；[预热](../../../src/index.ts#L231-L243) 无归属；[Catalog](../../../src/core/catalog.ts#L277-L325) 把取消当 fallback，[探测预算](../../../src/core/catalog.ts#L380-L467) 在凭据后才开始，可能超过 [UI 预算](../../../client.js#L665-L692)。[命令](../../../src/index.ts#L216-L225) 用初始守卫，[RPC](../../../src/dsh/rpc.ts#L77-L89) 每请求重评。代价：卸载后仍耗资源或迟发更新，慢凭据让 UI 提前失败，命令/RPC 拒绝不一致；不据此认定真实宿主注册泄漏。 | 用假宿主从 invoke 到 dispose 控制 in-flight；取消不写盘/更新路由，不重建池，不影响其他等待者；卡住凭据用端到端预算降级；两命令别名与 RPC 对同一模拟宿主状态判断一致。 |
| D-009 · P2 | [目录错误](../../../src/core/catalog.ts#L314-L320)、[状态记录](../../../src/core/catalog.ts#L646-L652) 可携上游原文，现有 [sanitizeProviderText](../../../src/shared/errors.ts#L117-L121) 主要压缩/限长，不是通用脱敏；[Logger](../../../src/core/logger.ts#L105-L125) 匹配已知样式，无法据此保证未知响应文本安全。[dump](../../../src/dsh/adapter.ts#L305-L311) 主动导出完整会话且无独立边界。另 [轮转](../../../src/core/logger.ts#L129-L145)/[读取](../../../src/core/logger.ts#L178-L192) 在 `maxFiles=1` 不一致；[日志 UI](../../../client.js#L1032-L1077) 清空动作失败可能被读取结果掩盖。 | 用非敏感哨兵覆盖目录错误、RPC 失败、轮转读/清、动态拒绝后清陈旧展示；默认仅可信元数据进入日志；给 dump 单列决策和隔离，保留默认关闭，未获准不改其格式。 |
| D-010 · P3 | README 双语写死测试数量；[release-check](../../../scripts/release-check.mjs#L35-L79) 版本正则只覆盖 `pkg@version` 而 README 用带版本 tgz，归档 required 列表未校验 types/DETAIL/task 排除；[客户端守卫](../../../tests/client-contract.test.mjs#L698-L718) 是部分字面量的子集而非所有动态动作；[CI](../../../.github/workflows/ci.yml#L25-L52) 不测声明的 20.18.1 下限，Linux 才查包。代价：绿灯可以漏掉安装说明、发行产物或最低版本回归。 | 仅加能抓上述问题的门禁：用伪文件名或隔离生成物检查真实性；真实归档、入口导入、最低版本至少一条安装/离线 lane 或明确下限未经 CI 覆盖，不擅自提高 engines 或新增发布动作。 |

## 4. 待验证风险和可选项

- **R-01 宿主/升级**：已装 DSH CLI manifest 为 `0.2.2-rc.5`，项目 dev SDK 固定同系列；peer 支持范围不等于实机覆盖。旧包安装、覆盖升级、插件换绑/重载/卸载、主题/语言/快捷入口、Windows 系统代理以及最小 Node 版本保留为验收项。SDK 负责宿主注册的 fiber 管理，先补测试再决定是否额外管理注册句柄。
- **R-02 私有协议**：真实 Google 邮箱与 tier 响应、未命名 5h 池、流终止标记与错误契约、当前环境是否允许登录和额度均未知。历史观测和测试夹具不能替代当前官方或经授权的现场证据。自动换号测试只做本地，不向真实服务触发额度耗尽，不扩大跨账号行为。
- **R-03 边界**：对 OAuth 浏览器 opener 子进程错误、workspace 多实例调度、可配置 endpoint/proxy 格式和旧镜像损坏，先用支持的运行条件确认触发率/保留需求；不要以目录扫描或真实凭据验证替代合成数据。文档的权限声明不推断为 Windows 所有 ACL 状态。
- **O-01**：只在两处需要同一决策、或已经出现差异时合并重复知识。零 bundler 下先用一组端到端用例校验两个 5h 选择端；不为共享几个布尔值引入生成器。若证明可在不改分发的条件下共享纯逻辑，再讨论。
- **O-02**：不引入新运行时依赖、通用事件总线、容器、前端 bundler 或大规模格式化。可选工作等测到维护收益后另开关联任务。

测试现状：本轮全套离线成功，正文、快照、流结果、数据等已有较强行为断言，不仅是 mock 计次；失败注入、竞态、最低运行时与真实安装仍是覆盖缺口。构建由锁文件和确定的 TS 配置约束，本轮实际仅证明现有 120 个生成物可逐字节匹配内存编译，以及 npm 白名单；不声称不同系统的二进制归档可复现，也不把历史打包当作本轮验收。