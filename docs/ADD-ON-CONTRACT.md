# 编写插件

插件（在代码中称为**包**）是某个专业、公司或任何其他人扩展 MutinyBIM 的方式。本仓库中的每个专业都是这样构建的，无需修改内核。你的插件也可以如此。

要运行一个循序渐进的示例，请从[你的第一个插件：一个花池](YOUR-FIRST-ADD-ON.md)开始。

契约定义在 `@permitzip/bim-pack` 中。其完整的、版本化的参考文档是 `packages/bim-pack/PACK-CONTRACT.md`；本页面是简版。

> **状态。** 契约版本为 1.14.0。它通过测试进行版本管控并强制执行，同一主版本内的变更是叠加式的。在首次标记公开发布之前，它仍可能发生变化；我们会在 `PACK-CONTRACT.md` 的变更日志中说明。

## 什么是包

一个包就是一个**清单**加上对版本化**扩展点**的**贡献**。

```ts
import { contribute, definePack, CALC_POINT, LINT_RULE_POINT, PARAMETER_SET_POINT, type Pack } from "@permitzip/bim-pack/runtime";
import { RETENTION_PARAMETERS } from "./parameters";
import { VAULT_TOO_SMALL } from "./checks";
import { RETENTION_VOLUME_CALC } from "./calcs";

export const ACME_PACK: Pack = definePack(
  {
    id: "acme",                 // your namespace
    name: "Acme stormwater",
    version: "0.1.0",           // your pack's semver; models pin this exact version
    kernel: "^1.14.0",          // the contract range you wrote it for
    description: "Retention vaults and a sizing check.",
  },
  [
    contribute(PARAMETER_SET_POINT, RETENTION_PARAMETERS),
    contribute(LINT_RULE_POINT, [VAULT_TOO_SMALL]),
    contribute(CALC_POINT, [RETENTION_VOLUME_CALC]),
  ],
);
```

`definePack` 会抛出一个 `PackDefinitionError`，一次性列出**所有**问题。宿主在加载一个包之前会运行 `runPackConformance(pack)`；它返回 `{ ok, problems }`。

**导入。** 一个包导入 `@permitzip/bim-pack`（或其较轻量的 `@permitzip/bim-pack/runtime` 入口）、`@permitzip/bim-units`，以及内核发布的用于类型导入的子路径。不导入 MutinyBIM 的其他任何内容。

## 清单

| 字段 | 规则 |
| --- | --- |
| `id` | 你的命名空间：2–24 个字母、数字或下划线的小写字符，以字母开头。保留：`firm`、`core`、`kernel`、`builtin`、`project`、`user`，以及第一方 id（`electrical`、`plumbing_gas`、`mechanical` 等）。 |
| `name` | 显示名称。 |
| `version` | 你的包的 semver。 |
| `kernel` | 你为其编写的契约版本范围。与 `PACK_CONTRACT_VERSION` 比对。 |
| `requires` | 你所依赖的其他包：`{ id, range }`。 |
| `description` | 用平实语言的一句话。 |

## Id

- 内置行使用裸 id（`sanitary`、`thermal`）。
- 公司行使用 `firm:<slug>`。
- **你的行是 `<pack>.<name>`**，小写下划线命名，最多 96 个字符：`acme.retention_vault`、`acme.required_volume`。
- 代理工具名称不能包含点，因此使用 `<pack>_<verb>`：`acme_size_vault`。

两个包不得贡献相同的 id，一个包行不得等于一个内置行。读取端会保留它不认识的 id，因此较新的服务器写入你的 id 不会破坏较旧的浏览器。

## 扩展点

每个扩展点都有一个 id、一个版本和一个项目类型。从 `@permitzip/bim-pack` 导入扩展点常量。最常用的一些：

| 扩展点 | 常量 | 你贡献的内容 |
| --- | --- | --- |
| `kernel.class` | `CLASS_POINT` | 对象类：构件如何被识别、它们在哪里绘制、它们的 IFC 映射。 |
| `kernel.element_kind` | `ELEMENT_KIND_POINT` | 一个你拥有的整体构件类型：其存储的形状、值、端点、锚点、符号、平面图形和检查。 |
| `kernel.parameter_set` | `PARAMETER_SET_POINT` | 类上的参数。每个数量都指定了计量单位类型和单位。检查器、明细表、代理工具和 IFC 导出可直接读取它们，无需宿主代码。 |
| `kernel.service` | `SERVICE_POINT` | 什么在流动（雨水、重力荷载），以及哪个网络适配器遍历它。 |
| `kernel.network_adapter` | `NETWORK_ADAPTER_POINT` | 链接规则和/或内核遍历并汇总的网络。 |
| `kernel.command` | `COMMAND_POINT` | 你自己的命令，带有严格的 zod schema 和 `execute`。它们与内核命令走相同的编辑主干和冲突规则。 |
| `kernel.pack_read` / `kernel.command_builder` | `PACK_READ_POINT` / `COMMAND_BUILDER_POINT` | 只读、绝不修改的读取操作，以及将输入转化为内核命令（或文字拒绝）的构建器。一个锁定的插件可以提供一个 Showcase 步骤，读取 `<packId>.showcase_commands`。它接受 `{ levelId }` 并按执行顺序返回 `{ commands }` 或 `{ refused }`。 |
| `kernel.agent_tool` | `AGENT_TOOL_POINT` | 代理工具描述符：仅数据（名称、描述、JSON Schema 输入、只读或写入、及其映射的命令或读取）。 |
| `lint.rule` | `LINT_RULE_POINT` | 在协调 lint 中运行的检查。 |
| `calc.calc` | `CALC_POINT` | 用 `defineCalc` 构建的计算：类型化输入、一个计算示例，以及一个指定了其方法的名称的结果。 |
| `calc.code_edition` | `CODE_EDITION_POINT` | 一个规范族及其版本和解析器。 |
| `library.space_use` / `library.space_use_rate_value` | `SPACE_USE_POINT` / `SPACE_USE_RATE_VALUE_POINT` | 空间用途和每种用途的费率（办公用途上的活荷载）。 |
| `kernel.library_rows` | `LIBRARY_ROWS_POINT` | 内置库项作为 JSON 行（字段、公式、明细表模板、标签类型、查找表、设计限值）。 |
| `kernel.symbol`, `kernel.view_graphics`, `kernel.diagram_layout` | | 事物在图纸和图上的绘制方式。 |
| `kernel.ifc_import_rule`, `kernel.ifc_relation` | | 你的类如何从 IFC 导入，以及导出到 IFC。 |

还有更多（管件族、管道产品、连接件端类型、路线约束、评级类型、设计限值默认值、计算表、发现来源、身份提供者、生命周期阶段等）。`KNOWN_POINTS` 列出了本版本读取的每个扩展点，`PACK-CONTRACT.md` 描述了每一个。

对于 IFC 关系，契约 1.14.0 在任一端接受 `{ synthetic: key }` 来命名一个合成对象。对生成的零件使用此形式：真实的记录 id 可能等于它们的键。纯字符串保留较早的查找顺序（先模型记录，再合成对象）。当合成对象缺失时，标记的键不会回退到模型记录。

### 一个参数集

```ts
import type { PackParameterSet } from "@permitzip/bim-pack/runtime";
import { ACME_CLASS } from "./ids";

export const RETENTION_PARAMETERS: readonly PackParameterSet[] = [
  {
    id: "acme.retention",
    label: "Retention",
    parameters: [
      {
        key: "acme.required_volume",
        label: "Required volume",
        classes: [ACME_CLASS.vault],
        valueType: "quantity",
        kind: "volume",
        unit: "ft3",
        group: "Stormwater",
        ifc: { pset: "Acme_Retention", property: "RequiredVolume" },
      },
    ],
  },
];
```

值存储在构件的 `values["acme.required_volume"]` 中，使用参数指定的单位，通过普通的 `set_element_values` 命令写入。

### 一条 lint 规则

```ts
import type { RuleDef } from "@permitzip/bim-pack/runtime";

export const VAULT_TOO_SMALL: RuleDef = {
  id: "acme.vault_too_small",
  version: 1,
  pack: "acme",
  severity: "warning",
  title: "Retention vault is smaller than its required volume",
  scope: "element",
  kinds: ["part"],
  run(ctx, el) {
    // read el.values, then ctx.emit({ rule, severity, elementIds, at, message })
  },
};
```

构件规则只对编辑触及的内容运行。如果你的规则读取其他类型（一个读取其下方基础柱的柱规则），在 `reads` 中列出它们，以便在它们变化时重新运行。

## 每个包都遵循的规则

- **仅通过契约。** 不导入内核内部代码。内核从不导入一个包。
- **类型化的单位。** 每个数量都指定了来自 `@permitzip/bim-units` 的计量单位类型。
- **增量式。** 规则或网络读取的是变更的内容，而非整个模型。在有帮助的地方按模型状态缓存（civil 包在一个 `WeakMap` 中按 `elements` 记录保留一次求解）。
- **平实语言。** 标题、拒绝和发现说明一个人看到的内容以及该怎么做。
- **引用你的方法。** 一个计算说明其依据的方法或条款。需要许可工作中检查的值应声明这一点。
- **模型中不含金钱。** 仅数量。价格是成本源之上的读取端视图。
- **发现缺失？** 如果你的专业需要内核无法表达的内容，请打开一个 `kernel gap` 问题。我们泛化内核；我们在内核中不针对你的专业做特殊处理。

## 测试你的包

`@permitzip/bim-pack` 附带一个测试工具，在包集的范围内让你的行通过真实引擎运行：

```ts
import { PackSet, installedFirstPartyPacks, runPackCalc, runPackConformance, runPackLint } from "@permitzip/bim-pack";
import { ACME_PACK } from "../src/pack";

const set = PackSet.create([...installedFirstPartyPacks(), ACME_PACK]);

it("conforms", () => {
  expect(runPackConformance(ACME_PACK).problems).toEqual([]);
});

it("flags an undersized vault", () => {
  const findings = runPackLint(syntheticSiteModel(), set);
  expect(findings.some((f) => f.rule === "acme.vault_too_small")).toBe(true);
});

it("sizes a vault", () => {
  const result = runPackCalc(set, { calc: "acme.retention_volume", inputs: { area_ft2: 10_000, depth_in: 2 } });
  expect(result).toMatchObject({ ok: true });
});
```

还有 `runPackNetwork(model, set, serviceId)` 用于网络汇总，以及 `packFieldRegistry(set)` 用于检查器读取的字段。本仓库的测试设置在测试运行之前安装第一方插件。

仅使用合成模型。`packages/bim-pack-civil/__tests__/fixtures` 和 `packages/bim-pack-structural/__tests__/two-bay-frame.ts` 展示了如何构建一个。

## 宿主如何加载包

- **第一方插件**始终安装（`installFirstPartyAddOns()` 来自 `@permitzip/bim-first-party`），位于每个模型自己的包之下。
- **模型自己的包**在设置中以其精确版本锁定。当模型打开时，宿主调用 `resolvePackPins(available, pins)`，构建集合并绑定到模型（`bindModelPacks`）。缺失的包按名称报告，绝不静默丢弃，其记录被保留。
- **内核代码读取当前生效的集合**（`activePackSet()`、`withPackSet`、`withModelPacks`）。一个进程可以服务多个具有不同包的模型。
- **外部包。** 一个插件可以作为一个包分发（`mutinybim.json`，格式 v1，在 `@permitzip/bim-library` 中），附带许可、作者、权利声明、已哈希的内容和签名。宿主仅在检查通过且一个人批准了该精确版本之后，才安装**数据**插件。**代码**插件默认被宿主的信任策略拒绝；信任某个操作员的操作员将其作为普通软件安装。

演示服务器目前仅加载第一方插件。使用上面的测试工具来运行你的包。

## 值得阅读的示例

| 包 | 展示 |
| --- | --- |
| `packages/bim-pack-civil` | 类、服务和网络、参数集、管道材质、两条 lint 规则和两个计算。良好的首选阅读。 |
| `packages/bim-pack-structural` | 线和点放置的构件、截面目录、荷载路径和 tributary 区域。 |
| `packages/bim-pack-site`, `packages/bim-pack-development` | 无几何记录的记录，以及在读取端定价的项目评估。 |
| `packages/bim-pack-architecture` | 带连接、宿主洞口、房间围合和 IFC 关系的构件类型。 |
| `packages/bim-pack-electrical`, `-mechanical`, `-plumbing` | 完整的第一方专业，包括代理工具和命令。 |
