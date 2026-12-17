# 连接 AI 助手

MutinyBIM 为 AI 代理与人类并肩工作而构建。本页面说明外部助手（Claude、ChatGPT、Grok、Cursor、Codex 或其他）**今天**如何与此仓库协作，以及即将发生什么。

简短版本：

| 今天 | 即将到来 |
| --- | --- |
| 将任何 MCP 客户端连接到核心工具服务器（`packages/bim-mcp`，最多 10 个工具），通过运行 `@permitzip/bim-script` 脚本来修改模型，并批准每次变更。（`packages/bim-mcp-packs` 中旧式的 `--packs` 服务器已**弃用**，转而使用脚本化方式。） | 其余宿主步骤集成的托管服务（Autodesk Docs 链接、持久的公司库）。 |
| 用脚本工具包及其命令行编写和检查脚本。 | 开源包中的完整编辑器，使工具和屏幕共享一个宿主。 |
| 通过同步协议驱动实时模型，就像演示中的脚本化代理那样。 | 一个托管的免费应用，你可以将自己的助手指向它。 |

## 对每个代理都成立的规则

- **代理绝不比其人员拥有更多访问权限。** 一个代理为一个已登录的人行动，使用与该人员绑定的它自己的参与者 id，只拥有该人员的精确能力。
- **相同的命令，相同的检查。** 代理发送与编辑器相同的意图命令。服务器在当前模型上重新运行每个命令，并以文字拒绝冲突。代理发送的任何内容都不会被按原文信任。
- **由人批准。** 脚本输出是一组普通的编辑批处理，带标签和预览，旨在由人员在落地之前批准。批准的样子取决于宿主应用。
- **你的助手，你的账单。** MutinyBIM 不会自己调用 AI 模型。

## 1. 工具服务器

`packages/bim-mcp` 通过模型上下文协议（Model Context Protocol）提供 MutinyBIM 的代理工具，支持 stdio（你的助手启动它）或可流式 HTTP（你的助手连接到一个 URL）。

### 工具

核心包刻意保持很小。它的主要工作是运行你的助手编写的脚本；模型能做的其他一切（墙、路线、设备、回路、图纸、明细表）都是脚本工具包中的函数，因此助手学习工具包，而不是一百个工具。

| 工具 | 作用 |
| --- | --- |
| `bim_script_reference` | 每个会话开始时使用一次。简短索引：工作流、按名称排列的工具包函数、脚本是否可以在这里运行。然后 `search` 一个主题、`topic` 查看一个完整函数或配方、`command` 查看一个命令的字段、`example` 查看一个完整脚本。 |
| `bim_check_output` | 检查脚本的 lint 和语法，带行号、不存在的工具包函数和命令、它的读取会发送的内容，或内核对输出的检查。不运行任何内容。 |
| `bim_run_script` | 运行一个脚本并检查其输出：预览。不保存；返回将变更的内容、`apply_with` 和脚本的 `script_id`。 |
| `bim_apply_output` | 在你批准后，将预览作为一个撤销步骤落地。重新运行脚本，使用预览运行时的内容，并且只精确落地预览过的内容。 |
| `bim_save_part_type` | 在你批准后，将零件脚本的零件类型和脚本保存到库中。 |
| `bim_model_summary` | 按类型计数、楼层、区域、系统、打开的问题、问题，以及读取的修订。 |
| `bim_query_elements` | 按类型、类、区域和专业的构件，带有编辑所需的事实。 |
| `bim_inspect_network` | 一个构件的互联系统，直到其设备。 |
| `bim_validation_issues` | 打开的验证问题，带涉及的构件。 |

插件包通过扩展点（`packages/bim-mcp/src/server.ts` 中的 `BimToolPack`）在同一服务器上注册更多工具，不触及核心。包成员资格集中在一处，即 `packages/bim-plugin` 目录。

**旧式单一用途工具族**（零件和设备、路线和管件、电气、给排水、视图、图纸、起草和详图、图纸集、明细表、协调 lint、组和阶段、关联模型）位于 `packages/bim-mcp-packs` 中。**这些旧式 MCP 包正在被弃用，转而使用 `@permitzip/bim-script`**：不会添加新的单一用途 MCP 工具，日常使用的 MCP 界面保持在**最多 10 个工具**。在 159 个包工具中，**138 个**已被脚本覆盖（见[脚本覆盖情况](./SCRIPTING-COVERAGE.md)），调用时返回指向其脚本等价物的提示；只有 **21 个**仍是真正的宿主步骤（渲染、打印、签发、公司/明细表库、Autodesk Docs、lint 设置，以及 AI 图纸/图片读取）。仅当你需要其中一个宿主步骤工具（或迁移期间的旧式工作流）时，才使用 `--packs <family>` 或 `--packs all` 启动服务器。在你的计算机上，打印的图纸、已签发的图纸集和保存的图片写入 `--files <dir>`（默认 `./mutinybim-files`）之下；明细表、公司零件、lint 设置和路线默认值保存在内存中；少数需要托管 MutinyBIM 的工具（Autodesk Docs 链接、分支、用 AI 读取图片、项目采用的规范版本）以平实语言回答它们在这里不可用。任何包进行的编辑都会先询问你，与核心包一样。

### 启动它

```bash
npm install
npm run mcp:http                     # http://127.0.0.1:3333/mcp
# or
npm run mcp                          # stdio (normally your assistant starts it; see below)
```

| 选项 | 默认 | 作用 |
| --- | --- | --- |
| `--http`, `--port <n>`, `--host <h>` | stdio | 在 `http://127.0.0.1:<port>/mcp` 提供可流式 HTTP。除非你传入 `--host`，它只监听这台计算机。 |
| `--model-server <ws url>` | 内存中 | 使用一个正在运行的模型服务器，例如演示的 `ws://127.0.0.1:3095/sync`（`npm run demo`），每个模型用 `--model <id>`。 |
| `--model <id>` | `demo` | 要服务的模型（内存中：每个以一层开始）。 |
| `--approve ask\|auto` | `ask` | `ask`：每个变更先在你的助手中询问你。`auto`：变更不问直接落地。仅限本地演示。 |
| `--read-only` | 关闭 | 仅读取和预览；每个编辑和保存都被拒绝。 |
| `--no-scripts` | 关闭 | 拒绝脚本。 |
| `--runner local\|container` | `local` | 脚本在哪里运行。`container`：每个脚本在一个全新的密封 Docker 容器中（见下文）。`--runner-image <tag>` 选择镜像。 |
| `--packs none\|all` | `none` | **已弃用。** 添加来自 `bim-mcp-packs` 的旧式单一用途工具族；请改为通过核心服务器使用 `@permitzip/bim-script`。 |
| `--files <dir>` | `./mutinybim-files` | 打印的图纸、已签发的图纸集和保存的图片存放位置。 |

对于图纸图，服务器从 `--files` 目录读取。图纸图片来自其 `images/` 文件夹。两个根目录都可以指向另一个卷。如果你在这些文件夹内使用符号链接或 Windows junction，升级前请复制文件到位或链接根文件夹本身。

内存模型服务器在服务器停止后不保留任何内容。

当操作系统本地的工具服务器通过托管 MutinyBIM 代理密钥编辑 Main 时，支持的文件后端权限在保存该快照之后返回带精确模型和 `committed_revision` 的 `save_receipt`。仅凭批准和内存更新不会产生它。如果保存未被确认，在重试之前检查模型。内存演示和较旧的权限不提供此快照回执。

### 在本地 Showcase 上尝试关联墙

启动 `npm run demo` 并等待 Showcase 连接。在仓库根目录的另一个终端中运行 `node --import tsx scripts/bim/showcase-ifc.mjs`。连接到 `http://127.0.0.1:3397/mcp`。此可选启动器在 1219.2 mm 处切割合成工作室 IFC 并将其提供给本地 Showcase 脚本宿主。它使用回环地址并请求批准。设置 `BIM_DEV_PORT` 和 `BIM_MCP_PORT` 以更改默认端口 3095 和 3397。

用 `bim_script_reference` 查找 `linked-wall-receptacle`。在一个全新的演示上检查并预览其源码。预期在 E-101 建筑西侧的分区上，站位 533.25 mm 处有一个双联插座。现有的 R-IFC 位于 1066 mm 处。一个在 R-IFC 处调用 `ctx.model.snapToLinkedWall` 且 `cutZMm: 1219.2` 的脚本应返回相同的墙和站位。请求 1300 mm 应返回 `null`。此夹具仅提供脚本几何。编辑器的实时链接刷新需要加载的参考。

### 批准

每个变更在落地之前都会询问你。服务器通过你的助手询问（MCP elicitation）：你看到将落地什么并批准或拒绝；助手不能替你回答。如果你的助手无法询问（它不支持 elicitation），变更会以文字拒绝，什么都不落地。`--approve auto` 不问直接落地变更；仅在你自己的计算机上的本地演示中使用它。

### 脚本在哪里运行

在你的计算机上，每个脚本运行在一个全新的 Node 进程中，使用 Node 的权限模型（它只读取自己的 bundle，不写入任何内容）、空环境，以及工具包的容量（1 GB 内存、30 秒、2 MB 输出）。Node 无法拒绝进程的网络，因此此运行器仅用于**你自己计算机上的你自己的脚本**。绝不在共享服务器上运行其他人的脚本。

运行他人脚本的宿主在带有拒绝所有网络的无隔离机器上运行相同的两个运行器文件。`ContainerScriptRunner`（`@permitzip/bim-script-runner/container`）在任何有 Docker 的机器上执行此操作：每次运行获得一个没有网络、只读文件系统、用户为 nobody、无能力且空环境的全新容器。在首次运行之前，它会检查容器；如果以上任何一项不成立，它会拒绝脚本并说明原因。从检出构建镜像：

```bash
docker build -f packages/bim-script-runner/Dockerfile -t mutinybim-script-runner .
```

然后用 `--runner container` 启动工具服务器。如果容器无法使用，服务器会说明原因并拒绝脚本。它绝不回退到本地运行器。

[运行器的 README](../packages/bim-script-runner/README.md) 涵盖了运行它及其限制。

### 连接你的助手

用你检出路径的绝对路径替换 `/path/to/mutinybim`。

**Claude Desktop**（`claude_desktop_config.json`）：

```json
{
  "mcpServers": {
    "mutinybim": {
      "command": "node",
      "args": ["/path/to/mutinybim/packages/bim-mcp/bin/mutinybim-mcp.mjs"]
    }
  }
}
```

**Claude Code：**

```bash
claude mcp add mutinybim -- node /path/to/mutinybim/packages/bim-mcp/bin/mutinybim-mcp.mjs
# or, with npm run mcp:http running:
claude mcp add --transport http mutinybim http://127.0.0.1:3333/mcp
```

**Cursor**（项目中的 `.cursor/mcp.json`，或 `~/.cursor/mcp.json`）：

```json
{
  "mcpServers": {
    "mutinybim": {
      "command": "node",
      "args": ["/path/to/mutinybim/packages/bim-mcp/bin/mutinybim-mcp.mjs"]
    }
  }
}
```

或者，通过 HTTP：`{ "mcpServers": { "mutinybim": { "url": "http://127.0.0.1:3333/mcp" } } }`。

**ChatGPT**（开发者模式下的自定义连接器）和其他托管助手从互联网连接到 HTTPS 地址，因此它们无法访问 `127.0.0.1`。要尝试它，运行 `npm run mcp:http` 并将其放在你控制的 HTTPS 隧道之后，持续你尝试的时间，并保持 `--approve ask`。本地服务器没有登录，因此任何拥有隧道地址的人都可以读取你的模型；绝不分享它。

**任何其他 MCP 客户端：** 使用上述命令的 stdio，或在 `http://127.0.0.1:3333/mcp` 使用可流式 HTTP。

### 一个工作示例

向你的助手提问：*"在 MutinyBIM 模型 `demo` 中，用脚本在 Level 1 上方 4 m 处添加第二层。"* 它这样做：

1. `bim_script_reference` 不带参数：脚本可以在这里运行，工作流，工具包。
2. 它编写脚本：

   ```ts
   import { defineScript } from "@permitzip/bim-script";
   export default defineScript({
     kind: "layout",
     reads: { levels: true },
     parameters: {},
     run(ctx) {
       ctx.edit({ type: "create_level", levelId: "level-2", name: "Level 2", elevationMm: 4000 });
     },
   });
   ```

3. `bim_check_output({ model_id: "demo", script: { source, reads: { levels: true } } })`：`status: "ok"`，无发现，以及 `script_id: "scr_…"`。这是脚本文本唯一一次被发送。
4. `bim_run_script({ model_id: "demo", script: { id: "scr_…" } })`：`status: "previewed"`，`changes: { creates: 1, edits: 0, deletes: 0 }`，以及 `apply_with`。模型还没有改变。
5. `bim_apply_output(apply_with.args)`：`apply_with.args` 按 id 而非文本命名脚本。你的助手向你展示 *"在模型 demo 中落地"作为一个撤销步骤：1 个新建、0 个变更、0 个删除。批准？"* 你批准；答案是带有新修订的 `status: "saved"`。
6. `bim_model_summary({ model_id: "demo" })` 现在计数为两个楼层。

如果模型在预览和批准之间移动了，应用回答 `stale_preview` 且什么都不落地；助手再次运行预览。如果助手改变了调用本身（比如重写了标签），应用会被拒绝并指明字段；发送未变的 `apply_with.args` 可以落地它。这个精确序列在 CI 中运行（`packages/bim-mcp/__tests__/oss-local-end-to-end.test.ts`）。

### 将编辑器选择带给助手

选择一个或多个原生模型构件，并在属性中选择**向助手询问选择**。编辑器制作一个未发送的草稿，包含精确的 ID、已保存的修订、分支、项目、模型和活动视图。它不包含几何、截图或构件属性。将草稿复制到你连接的助手中，或在你宿主提供时打开一个未发送的 composer。在发送之前添加你的请求。

草稿向 `bim_run_script` 提供 `selection_context`。一个带 `reads: { ids: "selection" }` 的脚本可以用 `ctx.model.selection()` 读取那些记录。服务器拒绝缺失或不匹配的选择，不会为你切换到更新的修订或另一个分支。如果回执已过期，在编辑器中重新附加选择。较旧的模型服务器仍可以显示预览，但无法应用锁定的编辑。

回执显示预览将变更哪些选中的 ID。仅报告的结果不变更任何内容。编辑仍需通过正常的 `apply_with.args` 流程获得批准。一旦锁定的预览被批准，它不会变基到更新的模型修订。

### 脚本只发送一次

助手为它发送和读取的每个字符付费，每次步骤都是如此。因此工具保留它发送的每个脚本并给它一个短 id：

| 助手发送 | 何时 |
| --- | --- |
| `script: { source, reads }` | 第一次。`reads` 可以在脚本将其声明为普通值时省略。 |
| `script: { id }` | 之后任何关于同一脚本的调用：检查后的预览，带其他值的第二次预览。 |
| `script: { id, replace: [{ old, new }] }` | 错误后的修复。`old` 是脚本中出现一次的精确文本（`all: true` 改变每一处）。未找到或找到多于一次的替换不改变任何内容并说明哪一个。答案携带变更后脚本自己的 id。 |
| `script: { key, version }` | 保存在库中的脚本。 |

id 与什么绑定，这样在你看到的预览和批准的变更之间什么都不能被替换：

- id 是人、脚本文本及其读取的指纹。另一个文本、其他读取或另一个人是另一个 id，只有发送脚本的人可以使用其 id。
- 成功的预览记录为它运行时的内容：模型、楼层或区域、值、选择，以及其输出的指纹。`bim_apply_output` 和 `bim_save_part_type` 按 id 精确重复运行并只落地该输出。命名其他值、其他选择、其他区域或其他模型的调用会被拒绝。
- id 持续 36 小时，比批准能等待的时间更长。之后答案变为"该预览已过期；再次运行脚本"。

答案也保持简短：搜索返回其两个最佳完整匹配，其余仅按名称；预览最多列出 40 个零件类型和少量平面图；长错误消息被截断并说明。每个都说明如何获取其余内容。

### 托管工具服务器

一个托管 MutinyBIM 的产品通过一个接口（`packages/bim-mcp/src/host.ts` 中的 `BimToolHost`）为工具服务器提供它自己对五个问题的回答，而工具保持不变：

- **谁在调用：** 人员和代表他们行动的代理运行。
- **他们是否被允许：** 宿主在读取模型之前检查读取访问权限，在编辑之前检查编辑访问权限，在任何模型服务器接触之前；在脚本运行之前被询问；它的库说明谁可以保存。
- **批准：** 一个关卡在任何内容落地之前做出决定。拥有自己的批准卡片和每个决策持久记录的产品仅在人员批准后通过调用（`hostDecidedApproval`）；本地宿主通过客户端询问（`elicitationApproval`）。
- **脚本在哪里运行：** 每个对话一个密封机器，绝不是服务于工具的服务器进程。
- **模型服务器：** 以该人在模型服务器上的会话。

还有一个可选的答案可以节省助手大部分需要再次发送的内容：**调用之间脚本保存在哪里**（宿主上的 `previews`，一个有两个方法 `put` 和 `get` 的 `ScriptPreviewStore`，按其 id 完整存储每条记录）。托管产品将它们保存在比重启和其最长批准等待更持久的地方（托管应用使用其账户数据库）；一个人的计算机使用 `MemoryScriptPreviewStore`。工具自行检查所有者、过期时间和 id，因此存储没有自己的规则。没有提供存储的宿主仍然可以工作：预览然后在 `apply_with.args` 中返回整个脚本，与以前一样。

`registerBimCoreTools(server, host)` 将核心包放在宿主已经运行的服务器上（它自己的传输、登录和中间件）；`createBimToolServer({ host, packs })` 构建一个就绪的服务器。

## 2. 在仓库中工作

最简单的方法：在一个 AI 编码助手中打开此仓库，并让它构建一个插件、编写一个脚本、修复一个 bug 或添加一个测试。指向：

- 插件的[ADD-ON-CONTRACT.md](ADD-ON-CONTRACT.md)；
- 脚本的[SCRIPTING.md](SCRIPTING.md)；
- 规则的[ARCHITECTURE.md](ARCHITECTURE.md) 和 [CONTRIBUTING.md](../CONTRIBUTING.md)（构建在内核之上、类型化的单位、性能预算）。

工具包参考从内核的命令 schema 生成，因此助手可以请求精确的命令形状：

```ts
import { searchReference, referenceMarkdown, commandFields } from "@permitzip/bim-script";

searchReference("route a duct");     // ranked commands and helpers
commandFields("route_run");          // fields and JSON Schema of one command
referenceMarkdown();                 // the whole reference as Markdown
```

## 3. 脚本和命令行

助手用 `defineScript` 编写一个脚本，然后针对模型的一个切片运行并检查它：

```bash
mutinybim-script run   script.json --slice slice.json --out output.json
mutinybim-script check output.json --slice slice.json
```

`check` 针对切片预览每个批处理并报告拒绝、将重新打开的内容、数量变更和 lint，不改变任何内容。输出是任何 MutinyBIM 服务器都接受并重新检查的普通 `batch_edits`。详情：[SCRIPTING.md](SCRIPTING.md)。

## 4. 通过同步协议使用实时模型

程序可以像编辑器一样加入一个实时模型。启动演示：

```bash
npm run demo        # dev server on http://localhost:3095, sync on ws://localhost:3095/sync
```

然后用来自 `@permitzip/bim-sync` 的同步客户端连接：

```ts
import WebSocket from "ws";
import { SyncClient } from "@permitzip/bim-sync";
import type { Actor } from "@permitzip/bim-kernel";

const actor: Actor = { id: "agent-1", name: "Layout agent", kind: "agent" };
const ws = new WebSocket("ws://localhost:3095/sync");
let started = false;

const client = new SyncClient(
  { send: (data) => ws.readyState === WebSocket.OPEN && ws.send(data), close: () => ws.close() },
  actor,
  {
    // Fires once the server's welcome has arrived, and again on every change.
    onView: (model) => {
      if (started) return;
      started = true;
      console.log("model has", Object.keys(model.elements).length, "elements");
      client.publishPresence({ kind: "working", note: "Adding a level" });
      const result = client.submit({ type: "create_level", levelId: "lvl-9", name: "Level 9", elevationMm: 36_000 });
      if (!result.ok) console.log("refused before sending:", result.error.message);
    },
    onOutcome: (request, outcome) => {
      if (outcome.status === "committed") console.log("saved", request.command.type);
      else console.log("not saved:", outcome.error.message);
    },
  },
);
ws.on("open", () => client.opened());
ws.on("message", (data) => client.receive(data.toString()));
```

`client.view()` 返回该客户端看到的模型（已确认的编辑加上它自己的待处理编辑），或在 welcome 之前返回 `null`。`packages/bim-devserver/scripts/agents.ts` 是一个完整示例：读取、思考、提交（有时从过期基准）并报告提交、变基和冲突的脚本化代理。

演示编辑器中的所有人都能看到代理的 presence 和它的编辑实时更新。

**在模型服务器上**，流程相同，有两个区别：`hello` 消息携带一个登录令牌和一个模型 id，服务器在加载模型之前询问其授权器该人可以做什么。仅拥有查看权限的人获得只读连接。见 `services/bim-authority/README.md` 和 `packages/bim-sync/AUTHORIZATION.md`。

## 5. 插件标准：工具包、技能和 MCP

`packages/bim-plugin` 将 MutinyBIM 的代理工具描述为一个 [Agent Plugins 1.0](https://agent-plugins.org) 包：

- **核心 MCP 服务器（`/mcp`）+ 弃用的旧式工具包。** `mcp.json` 交付单个核心服务器（`/mcp`，最多 10 个工具），由 `@permitzip/bim-script` 支持。其余约 11 个旧式每包 MCP 服务器和工具族（`model`、`drafting`、`ducts-pipes`、`electrical`、`plumbing`、`views-sheets`、`coordination`、`groups-phases`、`parts`、`calcs`、`schedules`，位于 `<base>/packs/<slug>/mcp`）**已弃用**，转而使用核心 MCP 服务器 + 脚本化，并在目录和技能中标记为 `deprecated: true`。
- **Agent Skills**（`packages/bim-plugin/skills/*/SKILL.md`），告诉助手如何与 MutinyBIM 协作。`mutinybim` 核心技能是脚本优先的；每个旧式工具族技能被标记为弃用并指回核心服务器 + `@permitzip/bim-script`。每个技能中的指导由人工编写；其 frontmatter 和工具列表从目录渲染（包中的 `npm run build:files`）。宿主应用用 `bimPluginSkills()` 读取相同的技能并在其上添加自己的注释；这里不写入任何宿主特定的内容。
- **MCP 清单（`mcp.json`）。** `renderMcpJson(baseUrl)` 默认只写入核心 `<base>/mcp` 服务器。（`{ perPack: true }` 仅用于与旧式每包 `<base>/packs/<slug>/mcp` 服务器的向后兼容，这些服务器已弃用。）
- **插件也带来工具。** 一个插件将代理工具声明为数据（`AGENT_TOOL_POINT`），并可以在它自己的包中将它们分组。

```ts
import { bimPackCatalogue, renderMcpJson, renderPackageFiles } from "@permitzip/bim-plugin";

bimPackCatalogue();                              // packs, their tools and caps
renderMcpJson("https://your-host.example/bim");  // mcp.json for your server
```

本仓库中的工具服务器（第 1 节）提供核心包。目录中的其他包今天由嵌入 MutinyBIM 的宿主应用提供；它们作为工具服务器包移入本仓库。

## 即将到来

- **为需要它的包提供托管服务**（Autodesk Docs 链接、分支、用 AI 读取图片）在托管免费应用中。
- **一个托管免费应用**，你可以将自己的助手带到那里。

在[ROADMAP.md](../ROADMAP.md)中跟踪进度。
