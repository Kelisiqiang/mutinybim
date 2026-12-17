<p align="left">
  <img src="packages/bim-ui/assets/mutiny-logo.png" alt="MUTINY" width="96" height="96" />
</p>

# MUTINY

开源建筑信息模型（BIM）软件

## 在本地下载并运行 MUTINY

你需要 [Node.js](https://nodejs.org/) 22.13 或更高版本。

**下载** — [克隆](https://github.com/permitzip/mutinybim)仓库，
[下载 `main` 分支的 ZIP](https://github.com/permitzip/mutinybim/archive/refs/heads/main.zip)，
或从 [Releases](https://github.com/permitzip/mutinybim/releases) 选择一个带标签的构建版本：

```bash
git clone https://github.com/permitzip/mutinybim.git
cd mutinybim
```

**安装并运行**内存编辑器演示版（无需数据库、Docker、账号或密钥）：

```bash
npm install
npm run demo
```

打开 <http://127.0.0.1:3095>。

**或者用 Docker 运行完整技术栈**（Postgres、模型服务器、本地登录、编辑器）：

```bash
docker compose up --build
```

打开 <http://localhost:3095/m/demo?view=plan>。

**托管版（免安装）：** [https://app.mutinybim.com](https://app.mutinybim.com)

---

# MutinyBIM

MutinyBIM 是一个基于浏览器的建筑信息模型（BIM）引擎。它为许多人和许多 AI 代理同时编辑同一模型而构建。它面向建筑项目上的每一个专业（工种）：建筑、结构、岩土、给排水、机械、电气、消防、总承包商，以及跟踪成本的业主或开发商。

其核心思想是一个共享内核，加上各专业（工种）插件。内核了解构件、类型、参数、带类型的单位、连通网络、空间、阶段、图纸和提交。它不知道什么是风管、配电箱或梁。每个专业都是一个插件，通过带版本的扩展点接入。本仓库中的插件只通过该契约构建，并由测试强制约束。

MutinyBIM 基于 Apache License 2.0 开源。PermitZIP 维护它，并在自家的工程实践中投入生产使用。

**从这里开始：** [`packages/bim-script/examples`](packages/bim-script/examples) 包含 30 多个可运行脚本，覆盖完整建筑、MEP 管线路由、计算、图纸集、交付物、墙体方案对比和治理检查。用 `npm run example -- rooftop-unit` 运行其中一个，或把它粘贴给连接到工具服务器的助手。

## 当前状态

MutinyBIM 正在积极开发中，并且已经能够端到端运行——从零配置的本地浏览器编辑器（`npm run demo`）到持久化的多人 Postgres 模型服务器（`services/bim-authority`）、托管应用（[app.mutinybim.com](https://app.mutinybim.com)）、独立 CLI（`packages/bim-cli`）以及 MCP 工具服务器（`packages/bim-mcp`）。

**本仓库中已有**

- **共享内核与核心服务：** 与专业无关的模型引擎（`packages/bim-kernel`）、带类型的单位（`bim-units`）、单位感知公式（`bim-formula`）、实体几何（`bim-geometry`）、CAD/DXF/DWG 辅助工具（`bim-cad`）、实时同步与分支（`bim-sync`）、矢量 PDF 图纸与出图校验（`bim-sheets`）、IFC 4.3 导出（`bim-ifc`）、确定性计算插件（`bim-calc`）、只读协调检查（`bim-lint`）、企业库（`bim-library`），以及带版本的插件契约（`bim-pack`）。
- **专业（工种）插件：** 建筑、结构、岩土（场地整平 TIN、雨水与场地市政设施、停车场/光环境）、场地约束、开发（仅计量的 pro forma）、电气（配电箱、回路、馈线、短路电流、单线图）、机械（空气管网、风管、通风）、给排水与燃气（给水、排水、通风、燃气、立管/轴测图）、热工与 EnergyPlus 建模（`bim-pack-thermal`），以及包含在官方插件包中的消防。
- **多企业协作、分支与可视化评审：** 工作副本与独立分叉、复制权治理、fail-closed 的受众隐私（`projectModelForAudience` 在授权方之外剥离企业范围内的私有备注）、可视化 3D 分支对比（编辑器中的 `Compare`），以及编辑器内的**代理评审队列（Agent Review Queue）**，用于在批准、附固定反馈退回或拒绝之前，以前后 3D 叠加和属性差异检查代理提出的编辑。
- **项目中心与治理：** 判定与溯源 Storybook、带留痕的问题/RFI、提交与分歧检查、责任分工、交付物矩阵、按精确受众的日期明细表、预算/工程量评审、变更单，以及已发图纸集的签收。
- **查看器、明细表与建筑模型编辑器（`packages/bim-editor`）：** 平面、3D、剖面/立面与 Arch D 图纸视图，放置、路由与布置，实时明细表（`bim-grid`、`bim-schedules-ui`），详图标注、圈阅与制图控制。可运行于任何实现了 `packages/bim-editor-host` 的宿主，包括零配置的内存演示（`npm run demo`）。
- **以代理为先的脚本与核心 MCP（`bim-script`、`bim-script-runner`、`bim-mcp`、`bim-plugin`）：** 一个刻意精简的核心 MCP 服务器（至多 10 个工具），由 TypeScript 脚本工具包（`@permitzip/bim-script`）支撑，每个脚本密封执行，编辑器内固定选区，以及精确的操作评审凭证。所有其他单一用途 MCP 服务器和工具包（`packages/bim-mcp-packs`、`--packs`）均以**核心 MCP 服务器 + 脚本工具包**取代而被**弃用**。
- **CLI、模型服务器与托管 Web 应用：** `packages/bim-cli`（`mutinybim`）、`services/bim-authority`（持久化的 Postgres 提交、WebSocket 实时同步、原生 OIDC 登录和按模型的 RBAC）、`apps/mutinybim-web`（[app.mutinybim.com](https://app.mutinybim.com)），以及一条命令启动的 Docker 栈（`docker compose up`）。
- **性能门禁：** 针对 25 万构件模型的实测预算，在 CI 中强制执行（[docs/PERFORMANCE.md](docs/PERFORMANCE.md)）。

**宿主提供的功能**

- 可选的企业集成（外部文件存储、关联的 Revit/ACC 模型、托管认证和持久企业库）接入 `packages/bim-editor-host`。本地演示独立运行在内存中（企业部件可选 SQLite 持久化）。

参见 [ROADMAP.md](ROADMAP.md)。

## 快速开始

你需要 Node 22.13 或更高版本。

```bash
npm install
npm run demo
```

打开 <http://127.0.0.1:3095>。编辑器打开的是**Showcase Campus** 模型——一个完整的多专业创意工作室与数据大厅园区（建筑、钢框架与基础、机械 RTU/CRAH 与柔性风管、480V/208V 电气配电与光环境、给排水/燃气立管与场地市政设施、岩土整平 TIN、热围护、项目中心判定与交付物、50+ 张 Arch D 图纸、3 个预置工作副本用于可视化分支对比，以及一个预置的代理评审队列），运行在开发服务器的内存模型上。首次启动会构建编辑器（约一分钟）；之后的启动复用该构建。在第二个窗口打开同一地址并加上 `&name=Priya` 即可协同编辑。停止服务器时不做任何保存。

其他专题演示：

```bash
npm run demo:arch        # 两层建筑亭（墙体、屋面、楼梯、吊顶天花图、剖面）
npm run demo:electrical  # 商业电气供配电、照明、控制、明细表与单线图
npm run demo:enlarged    # 放大平面图、剖面与立面，带实时详图气泡
npm run demo:mechanical  # 仅机械的老式屋顶机组与风管示例（f-a-demo）
```

### 用 Docker 运行完整技术栈

你需要带 Compose v2 的 Docker。

```bash
docker compose up --build
```

打开 <http://localhost:3095/m/demo?view=plan>。这一次编辑器连接的是真正的模型服务器，它把每次编辑都保存在 Postgres 中：停止栈、再启动，模型依然存在。打开第二个窗口并加上 `&name=Avery` 即可协同编辑。可登录的人是 You、Avery、Priya 和 Sam（单机本地登录，请勿暴露）。`docker compose down -v` 会删除模型。各服务的职责见 [docker-compose.yml](docker-compose.yml)。

### 独立模型服务器与浏览器登录

使用带 Compose 插件的 Docker。独立栈有自己的项目和数据库卷。已有项目支撑的安装可继续使用上面的命令，配合其原有的卷和项目权限。两个栈使用相同的回环端口，因此切换前先停止正在运行的栈。

```bash
docker compose -f compose.native.yml up --build -d
```

1. 打开 `http://127.0.0.1:3095/m/east-plant?view=plan`。使用此地址中的确切主机名。本地开发账号为 `mara` 和 `jules`，演示密码为 `east-plant-local-demo`。操作员可设置 `MUTINYBIM_DEMO_PASSWORD` 为至少 16 字符的替代密码。
2. 以 Mara 登录。打开 **管理 → 管理成员** 并复制**你的个人 ID**。首次登录会创建一个人。操作员随后指定第一个所有者。把下面命令中的 `PERSON_UUID` 替换为 Mara 复制的 ID。

   ```bash
   docker compose -f compose.native.yml exec authority node --import tsx src/create-native-model.ts east-plant --owner PERSON_UUID
   ```

3. 重新加载模型并再次登录。在第二个浏览器配置文件中以 Jules 登录并复制 Jules 的个人 ID。从 Mara 的**管理成员**中查询该 ID，选择一个角色并确认。Jules 现在可以凭这些权限重新打开 East plant。**管理 → 退出登录**结束当前标签页的会话。
4. 要带着已保存的模型和角色停止并恢复，运行 `docker compose -f compose.native.yml down`，然后运行 `docker compose -f compose.native.yml up -d`。保留命名卷。

对接其他提供方时，为本地测试注册 `http://127.0.0.1:3095/auth/native/callback`，设置 `MUTINYBIM_OIDC_ISSUER` 和 `MUTINYBIM_OIDC_CLIENT_ID`，对机密客户端还需设置 `MUTINYBIM_OIDC_CLIENT_SECRET`。用新配置重建 authority。内置的开发提供方仍监听 `127.0.0.1:9999`。authority 接受其已配置发行方的登录。不同发行方的身份是另一个人。[Native session and role guide](services/bim-authority/NATIVE-SESSIONS.md)

其他根目录命令：

```bash
npm test           # 单元测试（Jest）
npm run typecheck  # 各包的 TypeScript 类型检查
npm run lint       # ESLint，包括边界与许可证规则
npm run example -- rooftop-unit   # 在全新模型上运行一个示例脚本（packages/bim-script/examples）
npm run mutinybim-script -- run script.json --slice slice.json   # 对模型切片运行脚本
npm run mcp        # stdio 上的工具服务器，供助手启动（参见下文）
npm run mcp:http   # http://127.0.0.1:3333/mcp 上的工具服务器
npm run perf:bim:ci    # 25 万规模的性能门禁（繁忙机器上设 MUTINYBIM_PERF_BUDGETS=relative）
npm run perf:suites    # 构建全尺寸模型的性能测试，一次一个
npm run proof-packs -- origin/main HEAD   # 一段区间上的 proof-pack 提交规则
```

`BIM_DEV_PORT=3096 npm run demo` 在另一个端口启动演示。

要在本机保留可复用部件目录，用 `BIM_DEV_FIRM_PARTS_DB="$HOME/mutinybim-parts.sqlite" npm run demo` 以内存方式运行演示。这会在回环地址启动编辑器。在一个项目中绘制并发布一个部件及其尺寸，然后在另一个项目中打开**放置部件**。用同一个数据库文件重启以保留修订和发布凭证。如果保存回执丢失，用同一个浏览器配置文件和演示名在同一地址打开编辑器即可恢复原始发布。演示项目模型仍保存在内存中。[RTU-10 演练](packages/bim-editor/demo/firm-parts.md)包含两个示例项目，供试用发布、放置和更新评审。

## 仓库结构

包名使用 `@permitzip/bim-*` 前缀。带标签的发布将它们发布到 GitHub Packages（参见 [docs/RELEASING.md](docs/RELEASING.md)）。要修改代码，请在本工作区中操作。

**基础层**

| 包 | 作用 |
| --- | --- |
| `packages/bim-units` | 带类型的数量：尺寸、数量种类、面向每个专业的单位注册表、显式换算和显示配置。零依赖。 |
| `packages/bim-formula` | 一个作用于带单位字段的小型纯公式语言，用于明细表列、标签和库计算。 |
| `packages/bim-geometry` | 实体程序（轮廓、拉伸、回转、合并、切割、相交）经 manifold-3d 转为三角网格，带网格缓存。 |
| `packages/bim-cad` | CAD/DXF 几何、图层、块和 2D 图纸导入/导出辅助工具。 |

**内核**

| 包 | 作用 |
| --- | --- |
| `packages/bim-kernel` | 模型引擎：构件种类与类型、意图命令、连通路由、传播、校验、派生值、提交策略、图纸场景图和插件扩展点。在浏览器、服务器和 worker 中同样运行。 |

**内核上的服务**

| 包 | 作用 |
| --- | --- |
| `packages/bim-sync` | 后端中立的同步：线路协议、排序器、提交存储契约（租约、幂等性）、组提交、带追赶的客户端，以及授权契约。 |
| `packages/bim-sheets` | 图纸的矢量 PDF 输出，以及在 Node 上裁剪的 IFC 平面底图。 |
| `packages/bim-ifc` | IFC 4.3 导出：内核模型到 STEP Part 21，读取插件注册表，使插件定义的一切无需改动导出器即可导出。 |
| `packages/bim-calc` | 计算插件：面向每个专业的一个确定性、带单位类型的接口，带版本化代码和设计准则包。每个结果都注明其依据的条款或方法。 |
| `packages/bim-lint` | 对模型 revision 的协调检查：碰撞、设备布置、邻近构件、文档检查。只读。 |
| `packages/bim-library` | 企业库格式（类、字段、计算、明细表和标签模板、脚本）、分层与固定、插件包格式，以及基于文件的库提供方。 |

**插件契约**

| 包 | 作用 |
| --- | --- |
| `packages/bim-pack` | 插件唯一使用的导入：带版本的包契约、每个扩展点、测试支架和一致性套件。 |
| `packages/bim-plugin` | MutinyBIM 的 Agent Plugins 1.0 包：核心 MCP 服务器（`/mcp`）+ `@permitzip/bim-script` 技能，外加旧版工具包目录（非核心的每包 MCP 服务器和工具族以脚本取代而被**弃用**）。 |
| `packages/bim-first-party` | 安装每个宿主都加载的插件：电气、给排水与燃气、机械、消防、建筑与结构。一行调用：`installFirstPartyAddOns()`。 |

**专业（工种）插件**

| 包 | 作用 |
| --- | --- |
| `packages/bim-pack-architecture` | 网格、墙体、门、窗、洞口、楼板、吊顶、屋面、柱和楼梯，带连接、宿主留洞和房间围合。 |
| `packages/bim-pack-structural` | 钢梁、柱和杯形基础，一个小型宽翼缘目录，按用途的活荷载、从属面积（受荷面积）与重力荷载路径。 |
| `packages/bim-pack-civil` | 雨水篦、进水口、雨水口、出流口和轴线，沿重力管网的有理方法径流。 |
| `packages/bim-pack-site` | 场地约束（退线、通行权、洪泛区、市政设施容量）和地块记录，使场地规则在建筑绘制之前即成立。 |
| `packages/bim-pack-development` | 计租面积与交易假设，以及用读者自己的成本来源定价的 pro forma。模型从不存储金额。 |
| `packages/bim-pack-electrical` | 配电箱、回路、馈线与负荷、潮流、单线图、配电箱明细表、符号以及电气计算与检查。 |
| `packages/bim-pack-mechanical` | 空气管网、风管设计与布置、保温、通风、加压与补风。 |
| `packages/bim-pack-plumbing` | 给水、排水、通风与燃气管网、洁具当量、水力、燃气压力分区、立管与轴测图。 |
| `packages/bim-pack-thermal` | 热围护、设计日解析求解器，以及 EnergyPlus（`epJSON`）导出/仿真桥接。 |
| `packages/bim-pack-tutorial` | 演示插件扩展点端到端的最简参考插件。 |

**查看器与 UI**

| 包 | 作用 |
| --- | --- |
| `packages/bim-viewer` | 演示使用的浏览器平面编辑器：平面编辑、实时在场和实时图纸。 |
| `packages/bim-viewer-3d` | 3D 视图：来自内核的 three.js 几何、关联的 IFC 引用、平面剖切、剖切盒和拾取。 |
| `packages/bim-ui` | 品牌、主题契约与提供方（作用域化的 `--mutiny-*` CSS 变量），以及内置的 shadcn/ui 基础组件。 |
| `packages/bim-grid` | 虚拟化数据网格：窗口化、键盘、区间、剪贴板、编辑器、冻结列、ARIA 网格。对 BIM 一无所知。 |
| `packages/bim-schedules-ui` | 明细表界面：明细表网格、明细表构建器与库浏览器。 |

**工具与服务器**

| 包 | 作用 |
| --- | --- |
| `packages/bim-script` | 脚本工具包：`defineScript`、带类型的参数、覆盖内核命令的录制器、检查、运行器契约和 `mutinybim-script` 命令。 |
| `packages/bim-script-runner` | 每个脚本在一个全新 Node 进程中运行，使用工具包的限额和空环境。打包为两个文件，由密封宿主烤入其镜像；`LocalScriptRunner` 在你自己的电脑上运行它们，`ContainerScriptRunner` 在每个脚本一个全新密封容器中运行，用于托管他人的脚本。 |
| `packages/bim-mcp-packs` | **已弃用。** 旧版单一用途 MCP 工具包（`--packs`），正被以核心 MCP 服务器（`@permitzip/bim-mcp`）+ `@permitzip/bim-script` 取代而退役。 |
| `packages/bim-mcp` | 核心 MCP 工具服务器（至多 10 个工具：运行/检查/应用脚本与核心读取）、宿主接口（身份、权限、审批、脚本运行器、模型服务器），以及 `mutinybim-mcp` 命令（stdio 或 HTTP）。 |
| `packages/bim-editor` | 建筑模型编辑器：它的界面、内置的 shadcn/ui 基础组件、宿主提供方以及本机的独立宿主。 |
| `packages/bim-editor-host` | 编辑器所运行的宿主契约（模型服务器地址、身份、存储、可选服务）及其一致性检查。 |
| `packages/bim-object-store` | 宿主存放存储文件（图纸集、导出、图片）的地方：一个小的 `ObjectStore` 接口、一个内存存储和一个磁盘存储（`/disk`）。桶后端可插在它后面。零依赖。 |
| `packages/bim-devserver` | 开发服务器与演示编辑器：真实同步协议背后的内存排序器、预置工作副本和本地代理评审队列。不是生产服务。 |
| `packages/bim-cli` | 用于模型工作流、脚本执行和正式 PDF 出图校验的本地命令行界面（`mutinybim`）。 |
| `apps/mutinybim-web` | 免费托管 Web 应用（[app.mutinybim.com](https://app.mutinybim.com)）：账号、保存的模型、共享、编辑器、自带 AI，以及托管的 `/mcp` 端点。 |
| `services/bim-authority` | 模型服务器：先登录，每个模型一个持租约的所有者，Postgres 中的持久提交，WebSocket 上的实时同步与实时明细表。 |

## 一页架构

分层，从低到高。低层绝不导入高层。一个测试遍历每个导入，遇到新违规或新导入环即失败。

1. 单位、公式与几何。
2. 内核。
3. 同步、图纸、IFC、计算、检查与库。
4. 插件，仅通过契约。
5. 查看器与 UI。
6. 开发服务器与模型服务器。

对模型的每次更改都是一个**意图命令**（`route_run`、`move_elements`、`create_level`……）。客户端在本地运行该命令以预览。服务器在当前模型上以自己的代码再次运行同一命令，检查与客户端基准 revision 之后其他人所做的编辑是否冲突，然后提交一个**变更集（changeset）**。其他所有人收到该变更集。人和代理使用相同的命令和相同的检查。

更多：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)、[docs/ADD-ON-CONTRACT.md](docs/ADD-ON-CONTRACT.md)、[docs/SCRIPTING.md](docs/SCRIPTING.md)、[docs/PERFORMANCE.md](docs/PERFORMANCE.md)。

## 与 AI 助手协作

MutinyBIM 以代理为先。把 Claude、ChatGPT、Cursor 或任何其他 MCP 客户端连接到工具服务器，让它去修改模型：

```bash
npm run mcp:http    # 或让你的助手自行启动 `npm run mcp`（stdio）
```

核心工具服务器的工具列表刻意很小（至多 10 个工具）。它的主要工作是运行脚本：助手阅读工具包的参考，编写脚本，检查它，先运行一次不改变任何内容的预览，然后在你于助手处批准后落地。墙体、路由、设备、回路、图纸和明细表都是 `@permitzip/bim-script` 中的工具包函数，而不是独立的 MCP 服务器或工具，因此无论工具包如何增长，助手的上下文都保持很小。`packages/bim-mcp-packs` 中所有非核心 MCP 服务器和旧版 `--packs` 工具族均以**核心 MCP 服务器 + 脚本工具包**取代而被**弃用**。各助手的设置和一个完整示例：[docs/CONNECT-AN-AGENT.md](docs/CONNECT-AN-AGENT.md)。

助手也可以不依赖工具服务器工作：

- **命令行上的脚本。** `mutinybim-script` 对模型的切片运行脚本并检查输出。
- **同步协议。** 程序通过 WebSocket 连接开发服务器（或模型服务器），发送与人的编辑器相同的命令。
- **插件标准。** `packages/bim-plugin` 把 MutinyBIM 描述为一个 [Agent Plugins 1.0](https://agent-plugins.org) 包：`plugin.json`、`mcp.json`（交付唯一的核心 `/mcp` 服务器）和技能。旧版每包 MCP 服务器（`/packs/<slug>/mcp`）以核心 MCP 服务器 + `@permitzip/bim-script` 取代而被**弃用**。

代理获得的权限不会超过它所代表的那个人。代理以自己的名义编辑，与那个人绑定，在有人批准之前什么都不会落地。

## 贡献

我们欢迎工程师、建筑师、承包商、开发者和软件人的贡献。你不需要被加入仓库。分叉它、提出 issue，或发送 pull request。从 [CONTRIBUTING.md](CONTRIBUTING.md) 开始。

- 一个起步任务：[good first issue](https://github.com/permitzip/mutinybim/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)。
- 问题、想法和展示交流发在 [Discussions](https://github.com/permitzip/mutinybim/discussions)。缺陷报告和功能请求使用 issue 表单。
- 每次提交都需要 DCO 签名（`git commit -s`）。无需其他文书。
- 在共享内核之上构建，绝不在它旁边构建。专业逻辑放进插件。
- 工程计算获得 `needs licensed review` 标签，并由该专业的持证专业人员评审。

请阅读 [治理文档](GOVERNANCE.md)。安全问题请私下报告：见 [SECURITY.md](SECURITY.md)。

## 工程免责声明

MutinyBIM 是软件，不是工程判断。内置取值和公式在需要为许可工作进行核对的地方都做了标注，持证表格（如管件损失数据库）不随附。任何依赖它的设计由持证专业人员负责。

## 许可证与商标

代码基于 [Apache License 2.0](LICENSE) 授权。第三方声明见 [NOTICE](NOTICE)。

"MUTINY" 是 Archingen, PLC（d/b/a PermitZIP）的商标。"Mutiny" 和 "MutinyBIM" 作为本软件的使用，以及 MUTINY 徽标、图标和插图，同样是 Archingen, PLC 的商标，由其控制使用。Apache-2.0 许可证不授予商标权。见 [TRADEMARKS.md](TRADEMARKS.md)。

版权所有 © 2026 PermitZIP。
