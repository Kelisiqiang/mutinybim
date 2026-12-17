# 脚本

脚本工具包（`packages/bim-script`，`@permitzip/bim-script`）让人或 AI 助手编写一个小型 TypeScript 程序来修改模型或创建构件类型。脚本是智能体完成重复性或参数化工作的方式："每 12 英尺一个插座在 2 层"、"五种尺寸的静压箱"、"再加三层、每层 13 英尺"。

脚本从不直接编辑模型。它产出**普通编辑**（内核命令的 `batch_edits`）或**普通构件类型**。模型服务器会像对待任何其他编辑一样重新解析并运行它们，并由人批准。脚本从不运行在模型服务器内部。

## 第一个脚本

```ts
import { defineScript, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {
    count: { type: "number", label: "Floors to add", integer: true, default: 3, min: 1, max: 50 },
    height: { type: "quantity", kind: "length", unit: "ft", label: "Floor to floor", default: units.ft(13), min: units.ft(8), max: units.ft(30) },
  },
  run(ctx, v) {
    const levels = ctx.model.levels();
    let top = 0;
    for (const l of levels) if (l.kind === "level" && l.elevationMm > top) top = l.elevationMm;
    const step = units.in_(v.height, "mm");
    for (let i = 1; i <= v.count; i++) {
      ctx.edit({ type: "create_level", levelId: ctx.id("lvl"), name: `Level ${levels.length + i}`, elevationMm: top + i * step });
    }
    ctx.label(`${v.count} floors at ${units.in_(v.height, "ft")} ft`);
  },
});
```

发生的事情：

- `defineScript` 检查清单（kind、parameters、presets、reads），并返回一个定义，任何宿主都可以据此绘制表单。
- `v.height` 以一个带单位种类的 `Measure` 到达，从不是裸数字。`units.ft(13)`、`units.in(18)`、`units.mm(…)`、`units.m(…)` 构造度量；`units.of(kind, value, unit)` 构造任意种类；`units.in_(m, "mm")` 把度量读回某个单位。
- 每个 `ctx.edit(command)` 都按内核自己的命令模式解析，并立即应用到工作副本上，因此后面的读取能看到它。被拒绝的步骤会以步骤号和内核的原因停止运行。
- `ctx.id(prefix)` 给出在不同运行、相同脚本、相同取值和相同模型修订下一致的 ID。`ctx.random()` 以同样的方式播种。
- `ctx.label(text)` 是人在批准时看到的一行摘要。
- `ctx.calc(request)` 运行工程计算，`ctx.read(id, input)` 运行插件的派生读取（一个配电箱的每阶段负载、一次重新平衡或房间模板方案、一个风管尺寸、一个目录；`ctx.reads()` 列出它们），`ctx.propose(id, request)` 运行插件的提议器（按规范间距布置插座），都在脚本截至目前的模型上运行。一个读取的方案会用 `ctx.editSteps(plan.command)` 发送；提议的设备会用 `ctx.acceptGhosts` 放置。
- 工具包里的规划器所做的事情与编辑器的命令相同，作用在同一工作副本上：`documents.autoTag`、`autoDimension`、`packSheet`、`oneLine`、`scheduleRows`、`checks.clashes`、`building.surfacesAt`。`bim_script_reference` 为每一个都提供了一个工作示例。

## 脚本种类

| 种类 | 产出 | 使用 |
| --- | --- | --- |
| `layout` | 编辑 | `ctx.edit` |
| `route` | 编辑（运行） | `ctx.edit`，`routes` 辅助函数 |
| `part` | 构件类型 | `ctx.parts.define(typeId, definition)`，`parts` 构造器 |

构件脚本不得编辑；编辑脚本不得定义构件类型。

## 参数

参数类型：`quantity`（带一个单位种类和显示单位；以 SI 存储）、`number`（可选 `integer`）、`choice`、`boolean`、`text` 以及 `part_type`（模型已有的构件类型）。每一种都接受一个标签、一个可选描述、一个默认值，以及适用时的边界。

**预设（presets）**是命名的取值集合（`{ id: "p24x12", title: "24 x 12 with a 10 in outlet", values: { … } }`）。取值按预设覆盖默认、给定取值覆盖两者的顺序解析。未知的名称、缺失的必需取值或越界的取值会被以文字拒绝。

## 读取：脚本可以看到什么

脚本声明它读取什么。宿主只发送那**一片**模型，读取越界就是一个普通的错误，并指明要添加什么。

| `reads` 字段 | 提供 |
| --- | --- |
| `levels: true` | 楼层和模型设置（`ctx.model.levels()`）。 |
| `kinds: [...]` | 这些种类的每个构件（`ctx.model.ofKind(kind)`）。 |
| `ids: [...]` 或 `"selection"` | 这些构件，或人的选择（`ctx.model.selection()`）。 |
| `partTypes: [...]` | 匹配这些模式的构件类型，`*` 为通配符（`ctx.model.partTypes()`）。 |
| `calc: [...]` | 这些模型读取计算所需的每个构件，或当计算所需种类未知时所需的整个模型。 |
| `fields`, `rows`, `footprint` | 字段取值、明细表行和楼层轮廓（较新的读取；见工具包参考）。 |

用 `ctx.calcs()` 找出哪些计算读取模型，然后把它们各自的 ID 添加到 `reads.calc`。如果切片缺少某个计算所需的内容，`ctx.calc()` 会停止运行并说明要添加什么。

`ctx.model.get(id)` 返回一个构件或报错；`ctx.model.find(id)` 返回它或 `undefined`。脚本自己的编辑所产生的构件始终可读。

## 辅助函数

- **`parts`**：构件类型的构造器。截面（`rect`、`circle`、`polygon`）、实体（box、extrude、revolve、sweep、loft、导入的网格）及其连接与切割、实体可以跟随的参数、面上的连接件，以及每个视图的符号。
- **`routes`**：运行尺寸（`rect`、`round`、`oval`、`pipe`）、端点（`atConnector`、`atRunEnd`）、`routes.along(ctx, spec)` 用于穿过点的运行（内核放置管件），以及 `routes.branch(...)` 从干管接分支。
- **`building`**、**`equipment`**、**`documents`**：墙与洞口、空间、放置的构件、图纸与平面视图。

`searchReference(query)` 和 `referenceMarkdown()` 给出工具包参考。它由内核自己的命令模式和当前生效的插件生成，因此随内核的变化保持正确。`starterScriptItems()` 返回五个可复制的工作示例。

### 在门明细表中显示耐火等级

启用 Architecture 插件后，`building.door` 把 `fireRating` 存储为 `arch.fire_rating`。内置的门明细表通过 `fire_rating` 列读取该取值。从 `@permitzip/bim-script` 导入 `documents`，并在 layout 脚本的 `run(ctx)` 中调用 `documents.schedule`。

```ts
documents.schedule(ctx, {
  name: "Door ratings",
  classes: ["arch.door"],
  columns: ["mark", "fire_rating"],
});
```

用 `documents.scheduleFields(ctx, ["arch.door"])` 列出可用字段。在 `columns` 中使用每个字段的 `path`。

## 脚本不得做的事情

工具包在任何代码运行之前检查源码（`checkScriptSource`、`lintScript`）。脚本只导入 `@permitzip/bim-script`。它不得：

- 在运行时加载代码（`import()`、`require`、`eval`、`Function`）；
- 使用网络（`fetch`、`WebSocket`、…）或宿主进程（`process`）；
- 触及全局对象；
- 读取时钟（`Date`、`performance`）或使用计时器；
- 使用 `Math.random`（请用 `ctx.random()`）。

这些规则使一次运行是确定的：相同的脚本、取值和切片给出相同的输出。

## 输出

一次运行返回以下之一：

```ts
{ kind: "edits", label, steps, batches }   // batch_edits of at most 500 steps each
{ kind: "part_types", types }              // [{ typeId, definition }]
```

步骤绝不包含仅服务器的命令或嵌套批次。`parseScriptOutput` 会像服务器那样重新检查一个输出。

## 检查

`checkScriptOutput(model, output, options)` 在不提交任何内容的情况下检查一个输出，在笔记本上、CI 中或服务器上都是同样方式：

- 每个批次按顺序通过内核的预览：被拒绝与否、它会重新打开什么、哪些量发生变化，以及一个指纹，使批准能够判断模型是否已经前进；
- 可选地对每个批次所触及的内容做 lint；
- 对构件类型，内核的构件检查、一个连接件报告和每个视图的图片。

在任何代码运行之前，工具包还会读取脚本的源码（不执行任何代码），并指出每个只会在运行时失败的错误的行号：

- `lintScript(source)`：脚本不得做的事情，以及其形状（一个 `export default defineScript(...)`，一个种类）；
- `readsWarnings(source, reads)`：一个需要读取未发送的模型数据的调用；
- `kitUseWarnings(source)`：一个不存在的工具包函数（工具包有 `building.room` 却用 `building.rooms`）和一个不存在的 `ctx.edit({ type: "..." })` 命令，每一个都给出最接近的真实名称。

工具服务器的 `bim_check_output` 返回全部三项。检查的成本远低于一次失败的预览。

## 命令行

工具包的命令行有三个命令：

```text
mutinybim-script run   <script.json> --slice <slice.json> [--values '<json>'] [--preset <id>] [--out <output.json>]
mutinybim-script check <output.json> --slice <slice.json>
mutinybim-script pack  <dir> [--out <file.tgz>]
```

- **`run`** 对一个切片运行一个库脚本条目并写出输出。
- **`check`** 对照一个切片检查一个输出并打印报告。输出干净时退出码为 0，否则为 1。
- **`pack`** 从一个带 `mutinybim.json` 清单的文件夹构建一个未签名的库包。由人签署以发布。

`<script.json>` 是一个库 `script` 条目：key、name、version、language、kit 范围、manifest、source、license 和作者（`@permitzip/bim-library`）。`<slice.json>` 是一个模型切片（`format: "mutinybim-slice"`），由你持有的模型用 `sliceModel(model, reads, selection, features)` 生成，例如从开发服务器收到的模型。

命令逻辑是 `@permitzip/bim-script/cli` 中的 `runCli(argv, io)`。工具包从不自己打开文件或网络；Node 包装器提供文件访问和 TypeScript 加载器。

## 脚本在哪里运行：运行器契约

工具包定义契约；每种环境提供一个运行器（`ScriptRunner`：`id`、`limits`、`run(request)`）。每个运行器必须提供：

- 每次运行一个全新的进程；
- 无网络；
- 除工具包和运行的输入外无文件访问；
- 无子进程；
- 不高于 `RUNNER_CONTRACT` 的上限：1024 MB 内存、30 秒挂钟时间、2 MB 输出。

触及上限的运行会说明是哪个上限（`cap_memory`、`cap_time`、`cap_output`），且不会以相同方式重试。`script_error` 表示脚本抛出了异常；`runner_error` 表示运行器失败。`runFailureWords` 把任何失败变成通俗文字。

当内核在运行的脚本中拒绝一次编辑时，`bim_run_script` 返回 `code: "step_refused"`。结果包含 `kernel_code`（例如 `already_exists` 或 `invalid_value`）和 `element_ids` 以及消息。语法、运行时和工具包辅助函数错误使用 `script_error`。在脚本内部，`scriptRefusalOf(err)` 从捕获的编辑拒绝中返回内核字段。当一次编辑在脚本的切片上通过、却在全模型预检中被拒绝时，`has_issues` 结果包含同样的字段。检查中对应的被拒绝批次同样携带它们。

脚本中的两个错误曾经看起来像运行器失败，现在则说明它们是什么（`script_error`，并在有行号时附上脚本行号）：

- 一个脚本没有 `await` 的异步调用随后抛出异常："…（thrown by an async call the script didn't await: put await in front of it）"；
- `run()` 等待一个永不完成的东西："The script ended without a result: run() is waiting on something that never finishes"。

仍然存在的 `runner_error` 是机器的问题（它没有启动，或是从外部停止，通常是因为内存），它的文字说明了这一点：再运行一次同样的脚本，不要重写它。超过 3,500 个字符的脚本错误会被截断，并说明截断了多少，而不是被整体拒绝。

`runRunnerConformance(runner, targets)` 证明一个运行器满足契约：上限、全新进程、确定性、无网络、无文件、无子进程和每个上限。`packages/bim-script-runner` 就是运行器：`LocalScriptRunner` 在你自己的计算机上以全新 Node 进程运行每个脚本，使用 Node 的许可模型、空环境以及上限（工具服务器使用它；Node 无法对一个进程拒绝网络，所以它只用于你自己的脚本），而同样的两个打包文件会在一台网络全拒的密封机器上运行，供运行他人脚本的宿主使用。`ContainerScriptRunner` 是任何装了 Docker 的计算机上那台密封机器：每次运行一个全新容器、无网络、只读文件系统、用户 nobody 和空环境，在首次运行之前进行检查（`packages/bim-script-runner/README.md`）。工具包的 `runScript` 仍然在当前进程中运行脚本，供测试使用。

## 来源（Provenance）

脚本生成的构件类型携带来源：脚本、其版本和内容哈希，以及所用的取值（`partTypeItemsFromRun`）。`regenerate` 重新运行一个已保存的脚本，并说明每个构件类型是否仍然匹配。

## 其他语言的脚本

`scriptJsonSchemas()` 返回清单和输出的 JSON Schema，因此另一种语言里的生成器可以产出 `checkScriptOutput` 可接受的输出。

## 为某个阶段查找工作配方

现有的 `bim_script_reference` 工具可以列出 `setup`、`model`、`check`、`document` 或 `exchange` 的工作配方。添加 `search` 以缩小阶段，并可选择列出你目标插件已知的 ID：

```json
{"stage":"model","search":"rooftop unit","target_add_ons":["mechanical"]}
```

结果会点名计划中的插件、手动应用步骤、运行器可用性或已知模型前提，并给出配方及其规划元数据的摘要。用确切名称作为 `topic` 可读取完整的工作示例。这些是规划提示。参考不会检查模型实际的插件、打开工具、授予权限或批准一次编辑。
