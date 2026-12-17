# 架构

本页面解释 MutinyBIM 是如何构建的：分层结构、编辑如何从一个人或一个代理传递到其他人、插件在哪里接入，以及我们如何在百万级构件的规模上保持性能。

## 分层

每一层只能导入它下方的层。一个测试（`packages/bim-kernel/src/__tests__/import-layers.test.ts`）遍历 `packages/bim-*` 和 `services/bim-authority` 中的每个运行时导入。它在出现新的导入环或新的分层违规时失败。其基线文件列出了今天已知的几个债务；该列表只能缩短。

```text
 6  bim-devserver · services/bim-authority            run models, serve clients
    bim-mcp · bim-mcp-packs · bim-script-runner       serve agents, run their scripts
 5  bim-viewer · bim-viewer-3d · bim-ui · bim-grid    browser screens
    bim-schedules-ui
 4  bim-pack-* · bim-first-party                      trades, through bim-pack only
 3  bim-sync · bim-sheets · bim-ifc · bim-calc        services built on the kernel
    bim-lint · bim-library · bim-script · bim-plugin
    bim-pack (the add-on authoring surface)
 2  bim-kernel                                         the model engine
 1  bim-units · bim-formula · bim-geometry             pure primitives
```

该图是预期的形状。测试强制执行的规则如下：

- 原始层（units、formula、geometry）不导入任何位于其上方的层。
- 内核不导入任何构建在其上的包。
- 在内核内部，schema 层（registry、types、parts）不导入任何领域代码（connections、routing、load points），编辑主干（`command-core.ts`）不导入任何命令模块，也不导入任何派生输出（明细表、绘制、图纸、3D 视图）。领域通过主干的 handler 表注册其命令。
- 其他每个包都通过公共入口（`@permitzip/bim-kernel` 或其 `exports` 中的子路径）导入内核，绝不通过相对路径进入其源码。

单独的测试保持内核的专业中立性：一个棘轮机制统计内核源码中的专业词汇，该计数只能减少。证明插件（civil、structural）有测试证明它们不需要内核编辑。

## 模型

一个模型（`ModelState`）是一个修订号、按 id 索引的**构件**映射、构件之间的**连接**，以及模型**设置**。所有内容都是普通的、可序列化的记录。

- **构件类型**是注册表中的行。内核拥有一小套通用类型（楼层、管段和管件、零件、空间、区域、视图、图纸、标注、记录）。插件注册它们自己的类型，包括其存储的形状、端点、绘制方式和检查。
- **类型和参数。** 构件可以共享一个类型。构件上的值优先于其类型的值。插件添加参数集；每个参数都指定了计量单位类型。
- **互联的网络。** 管段（风管、管道、管线）是直线段，由管件连接。每个端点持有指向它所接触内容的链接，对端也链接回来。编辑只读取和写入它触及的构件。网络适配器（来自插件）遍历并汇总流量、荷载和其他数量。
- **组织。** 每个构件都属于一个组，并在一个阶段中建造，可选地在后续阶段中拆除。锁定的组拒绝编辑。
- **分区。** 构件落入分区（按楼层和区域，加上一个模型级的）。客户端可以只加载它需要的区域。
- **无几何记录。** 场地约束、项目面积、问题、提交、关卡和签署确认也是模型记录，因此它们像其他所有内容一样同步、合并和撤销。
- **模型中不含金钱。** 模型保存数量。价格来自读取端在读取时自己的成本源。

## 编辑如何流转

每个变更都是一个**意图命令**：一个小型 JSON 对象，例如 `{ "type": "create_level", "levelId": "lvl-2", "name": "Level 2", "elevationMm": 4000 }`。命令用 zod schema 定义，内核在运行前用其 schema 解析每个命令。

```text
 person or agent                   model server (or dev server)          everyone else
 ───────────────                   ─────────────────────────────          ─────────────
 build a command
 executeCommand() locally  ──────▶  receive { command, baseRevision,
 (instant preview)                    idempotencyKey, actor }
                                    planCommit():
                                      1. re-run the command on the
                                         current head with trusted code
                                      2. conflict if an authored field it
                                         sets changed since baseRevision
                                      3. derived values recompute;
                                         intent recorded since the base
                                         must still hold
                                    commit the changeset  ──────────────▶  apply changeset
 receive the outcome  ◀──────────   "committed" (maybe rebased), or
                                    "rejected" with a code (conflict,
                                    refused…) and a message in words
```

值得了解的要点：

- **服务器从不信任客户端的结果。** 它在当前模型上重新运行命令。命令读取和写入的内容来自那次运行。
- **意图上不存在最后写入胜出。** 如果两个人以不同方式设置了同一个 authored 字段，后来的那个会收到冲突并自行决定。派生值（如流量汇总）只是重新计算。
- **幂等性。** 每个请求都携带一个幂等键。重试会得到相同的答案。一个用于不同变更的已复用键会被拒绝。
- **批处理。** `batch_edits` 最多运行 500 个步骤，作为一个修订和一个撤销步骤。脚本将其输出作为批处理产生。
- **代理就是参与者。** 一个参与者（actor）是一个人或一个代理。一个代理为一个已登录的人行动（`agent:<userId>:<runId>`），只获得该人的能力，绝不多于该人的能力，并且是它自己的编辑会话。
- **会话。** 每个浏览器标签或代理运行都是它自己的会话。同一个人在两个标签页中可以与自己冲突，就像两个不同的人一样。
- **拒绝以文字表达。** 被拒绝的命令用操作人员语言说明原因（"Leg 3 is 0.51 ft long, but the elbow and transition there need 1.27 ft"）。

## 同步

`packages/bim-sync` 与后端无关。它定义了：

- **线协议**（`protocol.ts`）：客户端发送 `hello`（参与者、最后修订、可选令牌、模型 id、已加载区域、协议特性），然后是 `command`、`heartbeat`、`sync`、`interest` 和 `presence` 消息；服务器发送 `welcome`、`changeset`、`outcome`、`head`、`advance`、`area`、`presence` 和 `denied`。分支、合并、数量比较和实时明细表添加它们自己的消息。
- **定序器**，针对当前 head 一次决定一个提交；
- **提交存储**契约：带有 fencing、幂等性和原子 decide-and-write 的租约。`InMemoryCommitStore` 支持开发服务器；
- **组提交**：编辑一旦决定并写入就立即向其他人展示；作者仅在批处理持久化之后才听到"已保存"；
- **客户端**（`SyncClient`）：本地预测、掉线后的追赶、presence 和保存状态；
- **授权契约**（`authorization.ts`、`AUTHORIZATION.md`）：三种能力，`model.read`、`model.edit` 和 `model.issue`，由宿主提供的 `ModelAuthorizer` 回答。内置的 `NativeModelAuthorizer` 为每个模型提供具有 viewer、editor 或 manager 角色的成员。

**协议特性。** 客户端和服务器声明它们读取的特性。当每个对等端都能读取时，写入端才存储更新的形状。读取端是宽容的：它们保留它不认识的值。这让较新的服务器能够在滚动部署期间与较旧的浏览器共存。

### 两个服务器

- **开发服务器**（`packages/bim-devserver`）：一个进程，内存存储，一个定序器，一个位于 `ws://localhost:3095/sync` 的 hub，以及通过 esbuild 打包的演示编辑器、PDF 导出和指标页面。无登录。仅用于本地工作和演示。
- **模型服务器**（`services/bim-authority`）：生产形态。服务器在接触模型之前要求一个人登录。单个进程通过由数据库时钟判断的数据库租约在任何时候拥有一个模型；每个持久写入在同一语句中检查租约，因此过期的所有者无法写入。访问每隔几秒重新检查，丢失访问权限的人会在会话中途被断开连接或设为只读。客户端被路由到持有模型的进程。它还在整个模型上评估实时明细表，并在提交落地时修补它们。其 schema 位于 `services/bim-authority/db/migrations` 中，由它自己的迁移器应用。

今天模型服务器从 Supabase Auth 项目验证登录，并询问一个可插拔的授权器该人可以做什么。来自任何身份提供者的登录已在路线图上。

## 插件

一个插件（也称为包）是一个命名空间加上对版本化**扩展点**的贡献。内核、lint、计算和库层各自在读取它们的代码旁边声明它们的扩展点。`@permitzip/bim-pack` 在一个地方重新导出它们全部。

扩展点的类型，简要列出（完整列表见[ADD-ON-CONTRACT.md](ADD-ON-CONTRACT.md)）：

- **存在什么：** 类、构件类型、参数集、服务、管道材质和产品、连接件端类型、管件族、目录条目、零件类型、库行。
- **如何表现：** 命令、命令构建器、读取、网络适配器、派生区域规则、路线约束、评级类型、线连接、宿主洞口、围合构件。
- **如何检查和计算：** lint 规则、计算、规范版本、设计限值默认值、计算表、发现来源。
- **外观和导出：** 符号、平面图形、视图图形、图纸布局、IFC 导入规则和关系。
- **代理能做什么：** 代理工具描述符（仅数据）和代理工具包。

**包集合。** 一个 `PackSet` 是一个不可变的包集合，在模型打开时构建一次并绑定到该模型。内核代码读取当前生效的集合（`activePackSet()`），因此一个进程可以服务多个具有不同插件的模型，并且绑定到一个模型的包永远不会到达另一个模型。从集合派生的表按集合构建一次。

**第一方插件**（电气、给排水和燃气、机械、消防、建筑、结构）由 `installFirstPartyAddOns()` 在每个宿主中安装，位于每个模型自己的集合之下。它们存储的 id 早于契约，因此保留裸 id；所有其他插件将其 id 命名空间化为 `<pack>.<name>`。

**锁定。** 一个模型存储它使用的插件及其精确版本。缺少某个插件的宿主会按名称说明（"This model uses Zoning 1.2.0, which isn't installed"）并保留它无法读取的记录。

## 代理工具

`packages/bim-plugin` 是唯一描述 MutinyBIM 的 Agent Plugins 1.0 包的地方：`plugin.json`、`mcp.json`（交付单个核心 `/mcp` 服务器），以及 Agent Skills。所有非核心的每包 MCP 服务器（`<base>/packs/<slug>/mcp`）和 `packages/bim-mcp-packs` 中的旧式单一用途工具包已被**弃用**，转而使用核心 MCP 服务器 + `@permitzip/bim-script`。工具对第一方工具命名为 `bim_<verb>`，对其他工具命名为 `<pack>_<verb>`。

`packages/bim-mcp` 是工具服务器：核心工具的唯一实现，供本仓库的本地服务器以及任何托管 MutinyBIM 的产品使用。

```text
 MCP client (Claude, ChatGPT, Cursor, …)
      │  stdio or streamable HTTP
      ▼
 bim-mcp ── core pack: bim_script_reference · bim_check_output · bim_run_script
      │                bim_apply_output · bim_save_part_type
      │                bim_model_summary · bim_query_elements · bim_inspect_network · bim_validation_issues
      │     add-on packs (BimToolPack), registered after the core: bim-mcp-packs
      │       (parts · routing · trades · views · drawings · library · coordination · models · calc)
      │
      ├── host.models ─────────► model server (sync protocol, as the person)
      ├── host.runner ─────────► bim-script-runner: one fresh capped process per script
      ├── host.approvals ──────► the person decides before anything lands
      └── host.library / authorize / author
```

- **脚本执行优先。** 代理用工具包写一个脚本，检查它，运行一个不做任何保存的预览，然后在一个人批准后落地。落地会重新运行脚本，并且只落地预览过的内容（相同的输出哈希、计数和风险层级）作为一个撤销步骤；移动过的模型会回答 `stale_preview` 且什么都不落地；自身标签或计数与预览不同的调用会被拒绝并指明字段。模型能做的其他一切都是工具包函数，因此工具列表保持很小。
- **宿主决定五件事**（`BimToolHost`）：谁在调用，他们是否被允许（读取前 model.read，编辑前 model.edit，脚本运行，保存到库），一个人如何批准，脚本在哪里运行，以及模型服务器如何被访问。工具从不自行决定这些。
- **脚本绝不在服务于工具的服务器进程中运行。** 本地宿主在你的计算机上的一个全新的受限 Node 进程中运行它们（未做网络隔离；仅限你自己的脚本）。服务他人的宿主在带有拒绝所有网络的无隔离机器上运行相同的运行器文件。
- **插件包通过调用者工作。** 每个包工具都解析一个调用者（`ResolveBimCaller`：宿主的登录和权限检查，然后以该人在模型服务器上的会话，加上宿主的编辑前置关卡），并以类型化能力的方式获取它需要的任何其他服务（图纸 PDF 存储、公司零件库、关联模型、采用的规范版本等）。一个包绝不侵入其宿主。
- **本地宿主**（`@permitzip/bim-mcp/local`）是一个人在自己的计算机上：内存模型服务器（或一个正在运行的），通过客户端的 MCP elicitation 请求批准，以及本地运行器。

如何运行它并连接一个助手：[CONNECT-AN-AGENT.md](CONNECT-AN-AGENT.md)。

## 性能策略

MutinyBIM 从一开始就为大型建筑和多个编辑器设计。目标规模为 250,000 和 1,000,000 个构件。

- **默认增量。** 编辑只读取和写入它触及的内容。网络汇总、索引和缓存从变更的 id 携带前进（`registerRevisionCarry`），绝不在热路径上全模型重建。
- **索引读取。** 空间网格、分区索引、类索引和边界索引在无需扫描模型的情况下回答"什么在这个附近"。
- **结构共享。** 模型记录被冻结并在修订之间共享，因此一个提交只复制变更的内容。
- **服务器上的共享计算。** 一个实时明细表计算为所有打开它的人服务，更新在提交路径之外批量进行。
- **小的首次下载。** 沉重的内核特性位于子路径上（例如 `@permitzip/bim-kernel/rated-routes`、`/calc-sheets`、`/schedules`），并且每个第一方插件有一个精简的 `/host` 入口，因此编辑器加载迅速。
- **测量预算。** 包中的性能测试在规模上断言时间预算，perf 门检查 `docs/perf/mutinybim-budgets.json` 的每一行（[PERFORMANCE.md](PERFORMANCE.md)）。预算绝不会为了绿灯构建而提高。如果 TypeScript 中的热路径在真正的修复之后仍然太慢，它可能移到 Rust 并编译为 WebAssembly，在相同的接口背后，并在拉取请求中附测量数据。
