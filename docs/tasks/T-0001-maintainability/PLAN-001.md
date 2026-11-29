# T-0001 · PLAN-001 · 维护性与稳定性改造

**提交审批，尚未生效。** 规格：[SPEC-001](SPEC-001.md)。验收行为和债务 ID 见 [AUDIT-001](AUDIT-001.md)；各 W 项的状态与复跑证据只记 [PROGRESS](PROGRESS.md)。本版不是批准书、实施报告或发布许可。

## 1. 范围和顺序

保留四层、入口、同一 SDK、Node ESM、`node:test`、零 bundler、唯一运行时依赖 `undici`。不增加模型、身份来源、代理能力、UI 功能或轮切适用范围。第一批解决用户可见的退出/关闭误报、登录取消、流式预算和重放；账号/配额一致性、守卫和发布门禁分批跟进。规范的观察标准是审计矩阵 `B-01`～`B-11`，不是强行冻结已登记的缺陷。

实施前先确认现有局部修复如何交接。已有八个源码/客户端路径有未提交改动；不覆盖、暂存、提交、转移这些文件。经用户选择，基于已交接的可追踪候选工作，或在独立工作区使用经用户授权的基线；只有提交才会自动跨工作区可见。从 `0228d1a` 直接创建分支不会带上已观察的 5h/默认关闭行为；不得把它称为相同基线。若先处理无重叠项，也须重新记录 HEAD、差异指纹、矩阵和验证。以独立小改动交付可审查 diff，一个行为修复一个故障用例；不要求纯重构引入行为变化，不能以一次大改替代分步验证。

## 2. 最小目标架构与取舍

```text
index（实例作用域/生命周期装配，不持有业务数据）
 └─ dsh（DSH SDK 适配、RPC/命令策略、StreamChunk/可显示错误）
     └─ core（凭据、认证、目录、传输与诊断 I/O；APIs 向内核操作收口）
         └─ protocol（路由/回放/payload/目录与 SSE payload 解析；纯函数）
             └─ shared（通用错误/取消守卫、RPC DTO、原子写）
client.js 独立 Web 模块；使用现有 RPC envelope 和最终可发布的视图状态
```

| 选择 | 责任、接口与理由 | 备选、成本与不做条件 |
|---|---|---|
| A-01 实例作用域与所有权 | 每次插件 apply 一份生命周期。AuthManager 管理登录会话和按账号 refresh flight；ModelCatalog 管理按账号缓存/代数；transport 管理请求/读取生命周期和 pool。入口只联接卸载、中止及 disposer。单个调用方取消仅离开共享等待；实例卸载禁止新工作、撤销在途读和失效迟到结果。 | 继续靠 `ctx.effect` 清当前对象最便宜，但不能处理已在途跨模块任务。无需全局事件总线，优先给现有类最少的 signal/close 操作；宿主 SDK 已保证的释放不重复实现。 |
| A-02 凭据与偏好写入结果 | `CredentialStore` 是两个后端唯一协调者，区分服务“无记录”“异常”“有效记录”；晚挂载在宿主原子修改回调中再看 current。AuthManager 不暴露 token 给 RPC；接受本地删除不是远程撤销。账号偏好由 AccountService 管理持久化结果，Config 是宿主缺省语义，adapter/前端守卫采用该有效结果；保留公共构造器省略参数的安全默认。 | 文件单真源或只存服务会改变既有可用场景；不做。两端无法天然事务，必须展示未完成/部分成功，不能承诺恢复旧快照等于安全回滚。若卸载时拿不到服务又需跨重启保证不恢复，涉及新持久状态，另起完整方案与迁移审批。 |
| A-03 稳定请求身份与一次结果 | 请求先确定模型/档位和当前账号；普通重试固定身份，只有明确授权且未产出时、CAS 成功才可能让下一尝试改用选中的账号。重放资格、下一次是否强刷、容量次数分别记录。传输拥有头/总预算和取消，SSE/framer 拥有读锁/idle，adapter/assembler 拥有 DSH 可见的提交和终态；用户取消与 TIMEOUT、服务失败分开。 | 保持单循环加少量命名状态可行；若无两个调用者或测试无需独立边界，不抽共享 RetryEngine，不迁移整个 adapter。不更改 wire 字段、错误后端语义或重试上限来简化代码。 |
| A-04 一致的目录视图 | 后端用一个不含 token 的账号快照（内部身份、标签）贯穿目录缓存/凭据/tier，按账号键 + 代数提交；客户端由一个发布点拥有共享报告和 epoch/序号，设置与徽标订阅它，只有同账号有效缓存允许瞬断降级。公共 RPC envelope 不变。 | 只改前端无法纠正后端混合标签；大状态库或生成客户端不划算。优先在原文件内合并提交函数；只在不改交付形态或证明收益后再共享 5h 选择实现；本版用共同测试向量约束重复知识。 |
| A-05 单入口安全策略和可诊断错误 | 会话 state、环回规则、服务调用结果在各自边界校验。核心使用现有 `GatewayError`/少量内部原因；DSH 层保留现有公开错误码与 envelope，日志/RPC 只放可显示、有限、无正文的字段。运行时轮转与 read/clear 用同一文件索引语义。 | 不改合法授权、不关 TLS、不绕过服务限制、不扩大错误详情输出；不复刻 SDK。不能确定错误字符串是否安全就用代码、状态、阶段引用等允许字段。全量 dump 仍是独立 opt-in，是否更改不由“脱敏”名义偷带。 |
| A-06 最小工程门禁 | 沿用 `verify` 与现有 CI；对锁文件、新包文件列表、声明入口、最低 Node 支持作有目标的验证。架构/契约只维护实际会拦截的问题，技术手册双语同步。 | 不重建流水线、不安装 lint 平台、不变更引擎/版本/发布方式。最低版本如跑不到，记录限制并由维护者明确支持策略；不静默收窄。 |

### 状态和错误规则

- 登录：`idle → reserved → waiting → exchanging → discovering → committing → committed`，每个失败/取消分支最终释放监听、计时器与会话；只有 owner 清其 pending。取消在提交点前截断；若已进入无法撤销的宿主存储写，不能承诺“已撤销”，要区分已提交与待核实。刷新使用账号与授权代数；退出、刷新竞争或卸载后的旧结果不再写回；不刷新不存在的账号。保留 PKCE/verifier 内存内、有效凭据/过期判断与元数据可降级规则。
- 请求：`准备 → 等头 → 读帧/组装 → 提交 chunk → 终止/释放`。`responseHeaderTimeoutMs` 只管头，`idleTimeoutMs` 管无字节，`requestTimeoutMs` 在一次 HTTP 尝试从开始覆盖到正文收束；目录另外拥有前台 RPC 的整体截止时间。延续当前重试边界；如果要把总预算扩成覆盖整个逻辑重试链，先另行确认配置语义。所有错误、调用取消、早退/消费者 return、空响应、成功和卸载路径都要释放读锁与计时器。有限尺寸覆盖成功与错误 body；无明文输出的重试判据不是“只没输出正文”，usage/已开始的块也算已提交。流内 AUTH 重放不默认开启；`[DONE]` 如被支持应按终态处理，其适用范围须有可靠契约或受控证明。
- 目录：缓存只为指定账号负责；等待超时仅结束调用者，未许可的迟到结果不得更新已切号/登出的视图。取消不等于离线失败。配置数值与模型能力由原 schema/模型来源定义，不另建一份常量清单。

## 3. 文件对照与分段任务

对照：`index.apply` 仍是装配点 → 仅加实例生命周期；`CredentialStore.readVault/persistVault/deleteUnchecked`、`AuthManager.login/cancelLogin/getCredentialForAccount` 保留类与公共调用形状 → 在所属文件提取协调逻辑，最后删除已替换的私有分支；`AgyTransport`/`iterateSse` 保留网络与切帧分工 → 在 transport 内部引入有界的响应生命周期，公共返回形状不改；`Adapter.stream`/`assembleStreamChunks` 保留 → 明确重试和结果所有权；`ModelCatalog`、`AccountService.models`、`client.js` → 后者不再允许额外的无条件发布路径；`protocol/*` 的路由、payload、schema、签名主体保留，不移动。现在不决定新模块名、不造空目录、不删除文件。以下每行是可独立验证的预期 diff，验收失败只撤回对应增量，不回滚他人改动。回滚一律以可审查反向补丁或经允许的候选提交为单位，不使用 `reset --hard`、`clean`。

| W / Phase / 优先级 | 依赖 | 文件与改动边界 | 验收与回滚 |
|---|---|---|---|
| W-001 / 0 | — | 读指令与记录，定 Git HEAD/工作区/环境与证据保护。 | [PROGRESS](PROGRESS.md) 记录原有改动和指纹；不回滚用户文件。 |
| W-002 / 0 | W-001 | 复跑已存在离线基线，检查包清单，列行为矩阵。 | 两端类型、产物比对、离线测试及清单有结果；未执行真实安装/新归档单列。隔离验证不覆盖生成物。 |
| W-003 / 1 | W-002 | 审计、设计及文件计划，写任务索引/有效指针。 | [AUDIT-001](AUDIT-001.md)、本方案可追溯；按文件权限审阅。如需改方案增加编号保留旧版。 |
| W-004 / 2 · P1 | W-003 + 授权/基线交接 | 扩 `credentials/auth/oauth/transport/adapter/catalog/account-service/client-contract/index` 现有测试；先补最小正常和兼容特征测试，再将各缺陷的失败夹具随对应修复提交。不直接改产品逻辑。 | 缺省/既有偏好、服务优先/文件降级、v1/v2、原模型不变、输出后不重试、RPC/入口/安装清单均有可观察断言；库可构建。测试可独立撤回工具辅助代码，但不能删除原覆盖。 |
| W-005 / 2 · P1 | W-004 | [credentials](../../../src/core/credentials.ts)、[auth](../../../src/core/auth.ts)：提取服务读写/文件镜像和登录 owner 的极小内部接口，注入合成测试替身；[transport](../../../src/core/transport/http-client.ts)、[adapter](../../../src/dsh/adapter.ts)：把响应读取所有权、重试决策与调用处拆开。保持方法、路由协议与行为，先把调用经新边界转发，再迁实现、最后删内部重复路径。 | 先后跑特征快照、语义与编译；无公共 diff、无行为修复混入。若只需局部 helper，不新增文件；按内部转发增量回退。 |
| W-006 / 3 · P1 · D-001/D-002 | W-005 + 存储失败语义批准 | [credentials](../../../src/core/credentials.ts)、[auth](../../../src/core/auth.ts)、[oauth](../../../src/core/oauth.ts)、[account-service](../../../src/dsh/account-service.ts)，分别交付凭据写/删和登录取消修复。使用原主键与原子写；迁移回调只处理确认缺失；不把现有授权误删，不把未知后端状态报成功。 | `credentials/auth/oauth/account-service`：任一侧失败、store 晚挂、应用切换、正常拒绝/取消、已失效会话、新旧交错、部分提交。撤回代码不撤销写入；使用合成备份验证恢复，真实数据不触碰。 |
| W-007 / 3 · P1 · D-003/D-004 | W-005 + 流语义确认 | [http-client](../../../src/core/transport/http-client.ts)、[sse](../../../src/core/transport/sse.ts)、[oauth](../../../src/core/oauth.ts)、[auth](../../../src/core/auth.ts)、[stream-assembler](../../../src/dsh/stream-assembler.ts)、[adapter](../../../src/dsh/adapter.ts)、[guards](../../../src/shared/guards.ts) 按传输预算→流提交→重放拆分；区分调用者取消、头/idle/总超时、正文/传输错误。 | `transport/response/adapter/auth`：内存流停顿与持续字节、正文上限、取消/释放、终止一次、同身份、401→503→成功一次强刷、部分结果不重复。逐块反向补丁，没有数据迁移。 |
| W-008 / 3 · P1 · D-006 | W-006、W-007 | [account-service](../../../src/dsh/account-service.ts)、[adapter](../../../src/dsh/adapter.ts)、[client](../../../client.js)、按需 [rpc-contracts](../../../src/shared/rpc-contracts.ts)：关失败保持本次安全禁用且告知未持久化；开失败不得假装成功或启用；仍用原布尔字段和原失败 envelope，CAS 严格守成功条件。 | 用可控写盘故障、重启对象、已在途流、并发手动切换验证。回滚代码可能恢复误报，说明限制；不自动写值、扫描或覆盖用户偏好。 |
| W-009 / 3 · P2 · D-005/D-007 | W-005、W-008 + 配额例外确认 | [catalog](../../../src/core/catalog.ts)、[account-service](../../../src/dsh/account-service.ts)、[catalog-parser](../../../src/protocol/catalog-parser.ts)、[client](../../../client.js)：按先后拆为后端快照与前端提交守卫、5h 族选择。后端 status/模型摘要保持字段兼容；UI 以 epoch 发布，删除旧的绕行写状态路径。 | `catalog/account-service/client-contract`：逆序、登出、切换、同账号 stale、唯一异族、0%/周桶，以及旧 TS/浏览器 DTO。分别回退两个小批次，不删除有效旧缓存文件。 |
| W-010 / 3 · P2 · D-008/D-009 | W-006、W-007、W-009 | [index](../../../src/index.ts)、[catalog](../../../src/core/catalog.ts)、[commands](../../../src/dsh/commands.ts)、[rpc](../../../src/dsh/rpc.ts)、[logger](../../../src/core/logger.ts)、[log-service](../../../src/dsh/log-service.ts)、[client](../../../client.js)：生命周期/预算、动态守卫、诊断三个独立补丁。只保护已确认状态范围；dump 行为另批。 | `index/catalog/commands/log-service/logger/client-contract`：卸载后无池/迟发事件/新提交，单 waiter 可独立离开，端到端预算、电平及轮转、环回失败关闭且诊断不出正文。按补丁回滚；不清实际诊断数据。 |
| W-011 / 4 · P3 · D-010 | W-007、W-009、W-010 | [CI](../../../.github/workflows/ci.yml)、[release-check](../../../scripts/release-check.mjs)、[client-contract](../../../tests/client-contract.test.mjs)、[README](../../../README.md)/[English](../../../README.us.md)、[TECHNICAL](../../../TECHNICAL.md)/[English](../../../TECHNICAL.us.md)、[AGENTS](../../../AGENTS.md)：校验 tarball 清单和最低 Node 验证；把动态 RPC 断言和错误路径补全，去静态测试数，记录任务索引和稳定维护约束。不动发布目标或增加依赖；重要实际决策才记 ADR。 | CI dry run 或 runner 证据、装包测试、双语与链接、`npm run verify`；门禁和文档独立撤回，不删原测试。 |
| W-012 / 5 | W-006～W-011 | 最终候选执行全门禁、离线集成、真实产物与兼容检查；创建 `IMPLEMENTATION-001.md`（如早期已正式交付便顺次编号），同步任务生效指针与候选范围。 | 见第 5 节。任一阻断不能标 `DONE`；记录未验证项与候选差异。 |
| W-013 / 独立审查/验收 | W-012 | 由只读 Agent 按独立 `REVIEW-001.md` 评审有效实施报告和候选；修复留 `FIXES.md`，实质变更重交付新实施报告；复审后才写 `REPORT-001.md`，单列集成与发布。 | 阻断全部关闭、有复审证据、审批范围与候选一致；可选优化挂后续任务。没有发布授权不发布。 |

> 表中的 P1～P3 是修复优先级，不是实施授权；若批准仅覆盖部分项，先在任务页写有效范围，再把未批准项留待后续。

## 4. 兼容、失败恢复和风险

| 边界 | 旧读、新写与恢复策略 |
|---|---|
| 包/宿主/协议 | 旧公共 exports、`Bridge*`、plugin ID、provider/命令、RPC POST 路径/envelope、locale、客户端加载器和 `apply()` 容错不变。新字段只有确有需要、当旧客户端能忽略时才加；不使用必填字段暗中要求同步升级。保留 wire 请求序、方法、payload、模型 ID/档位、思考签名。用新旧 fixture 双向验；失败靠旧包回退，不改配置行 ID。 |
| 凭据 | 继续读取旧单账号/v2，写保持当前 v2 与同一宿主键及镜像文件；兼容目标是已支持 v2 的上一版本，不声称只读 v1 的版本能读 v2。无数据迁移工序、不远程撤销；验证正常场景双向，用合成数据做失败注入。部分提交后先区分成功的一端；不使用盲重放和假原子性。需要持久删除标记或改变服务权威时必须另行批准并重审回滚限制。 |
| 配置/偏好/缓存 | 默认 false 与现有成功写的 true/false 均保留，原对象字段合并方式不改变；已提交的真实偏好不能因代码回退被覆盖。缺失/损坏继续用 schema 默认或未验证缓存；新写沿用已支持的按账号快照格式。不执行清缓存、删除偏好、迁移日志等真实操作。 |
| 并发和发布 | 可控竞态先跑，最后在 Windows/Ubuntu 用正式命令确认默认测试隔离。发布流程和 Registry 均独立批准；验证历史标签不代表此次候选能发布。若工作区发生外部变更，失去对应的可追溯证据就重测，不改写历史报告。 |

**需确认（审批可给部分范围）：** Q1 局部未提交任务是否先复审并交接为新基线；Q2 是否允许 W-006 的失败可见语义，以及宿主服务不挂载时退出应返回“状态未确认”还是需另立迁移方案；Q3 唯一未标识的 5h 桶是否按全局池；是否有可引用的 `[DONE]`/SSE AUTH 证据（无则不扩展重放）；Q4 是否另准实际 DSH 隔离 profile 安装、覆盖与卸载，以及有无最低 Node 测试环境；Q5 opt-in dump 继续原样还是另开有界/权限变更任务。真实 Google 验证不含在审批请求中，须后续单独确认账户、环境、配额和运行窗口。

## 5. 交付门禁与人工验证

1. 小步使用目标用例、`npm run typecheck` 和适用的 `npm run verify`；候选最终用锁文件洁净环境 `npm ci`、`npm run verify`，真实打包到隔离目录（不发布），用 `release-check --archive-dir` 验证 tar 文件与身份、生成并验证 SHA256；检查实际 `package.json`/入口/locale/文档/开发文件排除、最终 Git diff 与 scope。测试使用假凭据、内存流、loopback 和临时文件；不删测试或用 mock 计次代替行为结果。
2. 宿主人工步骤（需授权）：用隔离 DSH profile 安装上一可用发行包，以合成数据建立旧配置/存储；装候选 tgz、检查能加载 provider 与三 tab，核对亮暗主题/语言、模型选择/5h 徽标、两个 CLI 别名、取消、日志、禁用/重载与回调端口释放；覆盖后用旧包重新加载偏好、凭据和目录文件，记录无效/失败恢复。不要改变当前 GUI 或实际 profile；最低版本、连接与安装结果单独记录。
3. Google 上游人工抽测（另需授权、未执行）：用许可账号按最少请求核对授权/取消、实际目录、流与附件/工具契约，不刻意消耗配额、不实际触发账号轮切、不保存授权链接/响应正文。否则列为未验证且不要声称兼容完成。
4. 重要阶段正式交付、Phase 5 自检送审、因实质变化重新候选：各落盘独立编号 `IMPLEMENTATION-00N.md`，绑定 HEAD 和未提交内容指纹、有效 SPEC/PLAN、W 项、验收命令与实际结果、偏差与风险；更新任务页候选状态、报告生效适用范围。不按编号大小自动切换。规格/计划实质变更走完整新版和重新批准，说明哪些旧 W/实施报告及证据失效并重验；非实质审查修正只记 `FIXES.md` 并交独立复审。P1 或独立审查阻断未解决不得生成最终完成结论。