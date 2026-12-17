# 你的第一个插件：花坛

本指南添加一个虚构的花坛。它不是制造商的产品，也不是结构设计或工程量计算方法。所有示例数据都是合成的。

完成后的代码在 `packages/bim-pack-tutorial/src/index.ts`。它唯一的包依赖是 `@permitzip/bim-pack`。宿主集成和测试引擎属于宿主，不属于插件。

## 1. 制作包

在一个有 Node 22.13 或更高版本的检出中：

```sh
npm ci
```

阅读 `packages/bim-pack-tutorial/package.json`。仓库的工作区模式已经包含它。全新的 `npm ci` 会链接该包；向已有检出中添加你自己的包后，运行 `npm install` 以刷新链接和 lockfile。也要把它加入 `packages/tsconfig.bim.json` 的公开导入。

对包的代码使用 `@permitzip/bim-pack/runtime`，对它的合规性和测试工具使用包根目录。不要导入内核的 `src` 路径或另一个工种的实现。[契约](ADD-ON-CONTRACT.md)列出这些要点。

## 2. 注册类和类型化属性

打开本页旁边的完成源码。`PLANTER_CLASSES` 声明 `garden.planter`，`gen.generic_model` 的子类。识别限制于明确携带该类的构件。贡献一个类不会放置任何东西，也不会把该类赋给每个通用构件。

`PLANTER_PARAMETERS` 增加两个实例属性：

| 键 | 类型 | 存储单位 |
| --- | --- | --- |
| `garden.soil_volume` | quantity，kind `volume` | `m3` |
| `garden.plant` | text | none |

单位是定义的一部分，不是附加在数字上的后缀。取值 `0.12` 意为 0.12 立方米。明细表引擎携带其数量种类并为显示而转换。这些取值在赋类之后用 `set_element_values` 写出。

`garden` 前缀属于包的命名空间。保持存储的 ID 稳定。一个新的标签无害；一个新的 ID 就是另一个类或属性。

## 3. 给它一个类型、明细表和标签

一个类不是几何。`PLANTER_TYPE` 通过 `PART_TYPE_POINT` 贡献一个单独存储的构件类型：600 mm 的方盒、一个平面方形符号、无连接件。`garden:planter@1` 是构件类型的存储 ID，不是注册表行 ID。本示例刻意保持形状固定。土壤体积是元数据，不改变方盒。

`PLANTER_SCHEDULE` 通过 `LIBRARY_ROWS_POINT` 贡献一个 `scheduleTemplates` 库行。它的类来源只找到 `garden.planter` 实例。它的字段是编号（mark）、植物和土壤体积。

`PLANTER_TAGS` 通过 `TAG_STYLE_PRESET_POINT` 贡献一个起始样式。它打印 `{mark}` 和 `{type}`。这是一个预设，不是已放置在视图中的标签。它的 `part` 类别使其对构件可用；它不会把选择器过滤到花坛类。示例刻意使用现有的 mark/type 字段，而不是假设任意命名空间的属性被每个标签字段读取器支持。

最后，`definePack` 组合清单和贡献。清单把包版本与其支持的契约范围分开固定。

## 4. 运行合规性和工作示例

```sh
npx jest packages/bim-pack/__tests__/first-addon-tutorial.test.ts --runInBand
```

该测试是仓库普通 Jest 套件的一部分，因此 CI 也会运行它。它对照当前契约检查合规性、固定包、放置其构件、赋类并写出两个取值。然后它检查真实明细表行的取值和渲染的标签文字。它还检查该示例只有契约依赖。

引擎测试向 `buildRowSet` 提供 `packFieldRegistry(set)`。没有它，明细表引擎默认注册表不包含包的类和参数字段。宿主拥有该注册表和范围。

合规性检查包的契约。它不证明几何正确、不证明宿主安装了包，也不证明其渲染结果有用。

## 5. 在本地演示中加载它

代码包作为应用代码运行。演示不会从磁盘发现任意包。宿主只加载其选入清单中命名的插件包，`MUTINYBIM_OPT_IN_ADDONS`（逗号分隔的包名）。每个列出的包导出其包为 `addOnPack`；本教程如此：

```ts
export const addOnPack = PLANTER_PACK;
```

脚本运行器在构建时读取该清单。本地 MCP 工具服务器和模型服务器（`services/bim-authority`）在启动时读取它。三者使用同一个读取器和检查。每个加载每个列出的包一次以检查其 `addOnPack`，而一个坏清单（无法加载的包、没有 `addOnPack`、第一方 ID、重复列出的 ID）会以原因停止构建或启动。运行器在哪里构建，就在哪里设置清单：

- **你自己的计算机。** 本地宿主在第一次运行脚本时构建运行器，所以把清单设置在该宿主的环境中：

  ```sh
  MUTINYBIM_OPT_IN_ADDONS=@permitzip/bim-pack-tutorial npm run mcp
  ```

  Web 宿主只在本地模式读取它，即单人自己的计算机：`MUTINYBIM_WEB_SCRIPTS=local MUTINYBIM_OPT_IN_ADDONS=@permitzip/bim-pack-tutorial npm run web`。其默认是密封脚本盒，该盒运行其镜像内置的运行器，而不是由该变量构建的运行器。
- **提供的镜像。** `apps/mutinybim-web/Dockerfile` 在没有选入清单的情况下构建运行器，因此它不带选入插件。容器运行时设置该变量不会改变任何东西：运行器已经构建完成。
- **你自己的镜像。** 在运行 `packages/bim-script-runner/src/build.ts` 的那一步设置 `MUTINYBIM_OPT_IN_ADDONS`，并安装这些包。构建会在运行器两个文件旁边写出 `opt-in-addons.json`（包、ID、版本）。

然后其中的脚本可以在固定了该包的模型上使用该包。携带一个包使它对宿主可用。只有脚本的模型固定了该包，运行器子进程中才会加载其代码。该清单不增加任何 MCP 工具：一个列出的包的智能体工具保持不在工具列表上，无论带不带 `--packs`，而脚本用 `ctx.read` 触达其读取。

**查找一个读取。** 在列出该包的工具服务器上调用 `bim_script_reference({ target_add_ons: ["<packId>"] })`。索引在 `addon_reads` 下列出该包的读取，每个读取的标签、包 ID、版本和调用签名；不带 `target_add_ons` 时，索引在 `opt_in_add_ons` 下点名列出的包。添加 `search` 查找一个读取，或用 `topic` 设为它的 ID 以查看如何调用它。列出读取不会打开任何东西：脚本仍然需要一个固定了该包的模型。教程包目前贡献库数据。一个包通过把读取贡献到 `PACK_READ_POINT` 来发布一个脚本读取。

**提供一张 Showcase 图纸。** 贡献一个名为 `<packId>.showcase_commands` 的可选读取。它接收模型和 `{ levelId }` 并返回 `{ commands: [...] }` 或 `{ refused: "what to change" }`。种子传入 `L1`。放置位置和图纸编号在插件中选择。要用你选择的包播种 Showcase，把它们导出的包对象传给现有的种子函数：

```ts
import { createShowcaseDemoModel } from "@permitzip/bim-first-party/seed";
import { addOnPack } from "@permitzip/bim-pack-tutorial";

const model = createShowcaseDemoModel("showcase-demo", { optIn: [addOnPack] });
```

种子固定每个选定版本，然后应用每个包自己的 Showcase 命令（如果它提供）。只传入模型 ID 调用种子会构建标准 Showcase。要检查为固定模型提出的编辑，打开该读取的参考主题——一个调用 `ctx.read` 并按顺序报告命令类型的脚本。在运行它之前设置它的层 ID 并声明该读取所需的模型数据。

**模型服务器。** 在它启动的地方设置同一清单：

```sh
MUTINYBIM_OPT_IN_ADDONS=@permitzip/bim-pack-tutorial \
MUTINYBIM_OPT_IN_INVENTORY=/usr/local/lib/mutinybim/script-runner \
  npm --prefix services/bim-authority start
```

每个列出的包必须能从 `services/bim-authority` 解析；在检出中它可以，提供的镜像不复制任何包，所以你自己的镜像要复制它们。`MUTINYBIM_OPT_IN_INVENTORY` 命名运行器的构建文件夹（或其 `opt-in-addons.json`）。当它被设置时，服务器把它与运行器的清单比较，任何插件的包、ID 或版本不同时拒绝启动，因此脚本绝不会在服务器缺少插件的情况下运行，反之亦然。未设置时，服务器启动并说明它没有比较。与运行器一样，一个列出的插件是可用，不是开启：服务器提供的模型只有通过固定它才能获得它。

编辑器和演示服务器还没有读取该清单：每个宿主都自行打包编辑器，所以清单必须到达每个宿主的构建。对这次本地练习，在**两者**上都显式使该包可用。这些是临时的检出编辑，不是生产宿主要发布的改动。

在 `packages/bim-editor/src/contracts/building-model/installed-packs.ts` 中，添加这个导入：

```ts
import { PLANTER_PACK } from '@permitzip/bim-pack-tutorial'
```

把它追加到现有的 `INSTALLED_PACKS` 数组。这使它可在浏览器的模型设置中使用。仅可用不会在模型中把它打开。

在 `packages/bim-devserver/src/server.ts` 中，添加：

```ts
import { createPlanterDemoModel, installPlanterDemoHost } from '../../bim-pack/__tests__/fixtures/planter-demo'
```

紧接在 `installFirstPartyAddOns()` 之后调用 `installPlanterDemoHost()`。对本次练习，替换现有的 `const startingModel = ...` 选择为：

```ts
const startingModel = createPlanterDemoModel()
```

该辅助函数与测试运行的是同一宿主代码。它固定 garden 0.1.0，创建一个 Garden 层，在原点放置 P1，赋它的类并写入 Lavender 和 0.12 m3。它使用真实内核命令，不是手工构建的构件记录。它的特性升级策略仅用于本次当前检出的本地演示。它不是包的一部分，不得复制到生产宿主。该辅助函数只把 garden 安装为可选插件；如果你改过这个演示，保留任何其他可选插件。第一方插件保持安装。

这些源码改动后重启演示：

```sh
npm run demo
```

打开终端里打印的本地地址。模型已在 Garden 上放置了 P1。它的设置固定了 **Tutorial garden**；两个宿主必须都可用该同一版本。该插件还会出现在 Building Model > Manage > Model settings > Add-ons 中。

该辅助函数展示了第二个花坛的放置序列：`place_part`、`set_element_class`，然后 `set_element_values`。使用你模型的实际层和构件 ID。从目录放置一个构件时，仅贡献一个类不会自行赋类。

从 **Planters** 创建一个明细表。它应该有一行 P1，带 Lavender 和一个等于 0.12 m3 的土壤体积（以模型的显示单位）。从 **Planter mark and type** 创建一个项目标签样式，然后给 P1 打标签。它应该打印两行：`P1` 和 `600 mm square`。

如果类、模板或类型缺失，在改动插件之前检查两个宿主清单、选入清单、模型的插件固定和重启。一个类型可以存储在模型中，而其包的类或字段不可用。

练习结束后停止演示并还原两个本地宿主编辑。把教程包及其测试保留为你自己包的起点。
