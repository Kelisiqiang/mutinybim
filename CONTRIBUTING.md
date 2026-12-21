# 为 MutinyBIM 做贡献

感谢你的参与。MutinyBIM 由软件开发者和各专业工种（每支建筑专业）的持证专业人士共同构建。你不需要同时是两者。

本指南涵盖签署（DCO）、环境搭建、测试、每项变更必须遵循的规则、如何认领 issue，以及如何评审 pull request。

## 贡献者的评审技能

你可以直接阅读这些指南，也可以在本 checkout 中与编码代理（coding agent）配合使用。

- [Kernel Lens](.agents/skills/kernel-lens/SKILL.md) 帮助你在写代码之前判断一条规则应该归属哪一层。从 [MutinyBIM 分层指南](.agents/skills/kernel-lens/references/mutiny-os.md) 开始。
- [Feature QC](.agents/skills/feature-qc/SKILL.md) 带你完成 [本地 MCP、Showcase 与编辑器检查](.agents/skills/feature-qc/references/mutiny-bim.md)。使用 [证据模板](.agents/skills/feature-qc/references/evidence.md) 把你在所评审 commit 上实际测过的内容链接起来。

在 Codex CLI 或 IDE 中，调用 `$kernel-lens` 或 `$feature-qc`。其他客户端可以直接阅读这些链接的文件。这些指南无需插件即可工作。

[MutinyBIM Review](plugins/mutinybim-review/plugin.json) 在一次已连接的评审开始时，从 main 上的单个 commit 加载这两份指南。该插件不增加任何模型连接，只打包入口点。使用下面的命令从已评审的 commit 构建归档。

```sh
git archive --format=zip -o mutinybim-review.zip HEAD:plugins/mutinybim-review
```

## 为你的 commit 签署（DCO）

我们使用 [Developer Certificate of Origin](https://developercertificate.org)（DCO），而非贡献者许可协议。每个 commit 都必须带有 `Signed-off-by` 行，写明你的真实姓名以及一个可以联系到你的邮箱：

```text
Signed-off-by: Your Name <you@example.com>
```

Git 会帮你添加：

```bash
git commit -s -m "fix(sheets): keep title block text inside its box"
```

签署即表示你简略地担保：

1. 该变更是你写的，或者你有权按项目的开源许可证提交它；
2. 如果它基于此前的工作，那些工作处于兼容的开源许可证下，你有权连同你的修改一起提交；
3. 或者一位能够担保 (1) 或 (2) 的人把它给你了，并且你没有改动它；
4. 你理解这项贡献以及你的签署是公开的，会被永久保存。

可在 <https://developercertificate.org> 阅读全文。如果某个 commit 没有签署，每个 pull request 上的检查都会失败。要修复最后一个 commit，运行 `git commit --amend -s`。要修复多个，运行 `git rebase --signoff main` 并强制推送你的分支。

贡献按 Apache License 2.0 授权，与本项目相同。

## 环境搭建

你需要 Node 22 或更新版本，以及 Git。

```bash
git clone https://github.com/permitzip/mutinybim.git
cd mutinybim
npm install
npm run demo             # 默认的 Arch + MEP 展示编辑器，http://localhost:3095
npm run demo:arch        # 仅建筑的两层凉亭展示
npm run demo:electrical  # 商业电力、照明、控制与单线图展示
npm run demo:enlarged    # 放大平面图、剖面与立面详图展示
npm run demo:mechanical  # 遗留机械风管器件演示（f-a-demo）
```

demo 把模型保留在内存中。它不需要数据库、不需要 Docker，也没有账号或密钥。要对接真实模型服务器及其 Postgres 存储，请改用 `docker compose up --build`（参见 README）。

## 测试

```bash
npm test            # 单元测试（Jest）
npm run typecheck   # TypeScript
npm run lint        # ESLint、边界与许可证规则
```

开发过程中可以只跑某个包的测试，例如：

```bash
npx jest packages/bim-pack-civil
```

CI 在每个 pull request 上运行相同的检查。它不使用任何密钥，也不调用任何 AI 模型。触及内核（kernel）、同步层（sync）、查看器（viewer）、编辑器或模型服务器的 pull request 还会运行 **性能门控**（`npm run perf:bim:ci` 与 `npm run perf:suites`；参见 [docs/PERFORMANCE.md](docs/PERFORMANCE.md)），而每个 pull request 都会对其 commit 运行 **proof-pack** 检查。

需要 Postgres 的模型服务器测试针对一个一次性的本地数据库运行。参见 `services/bim-authority/README.md`。

## 基石规则：在内核之上构建，绝不在旁边另建

MutinyBIM 让所有专业工种共享同一个内核（kernel）。每项变更都遵循这些规则。

- **先找通用概念。** 在为某个专业工种添加东西之前，先问问它下面藏着哪个共享概念。清单（schedules）、标签（tags）、荷载（loads）、连接（connections）、系统（systems）、规格选定（sizing）、检查（checks）和单位（units）都是共享的。电气配电箱（panel）、燃气荷载和给排水器件都是这些概念的实例。把共享概念构建一次，然后用配置、目录数据或插件（add-on）来表达该专业。
- **专业逻辑放进插件。** 内核不命名任何专业工种。插件通过 `@permitzip/bim-pack` 接入版本化的扩展点。插件绝不伸手进内核内部，内核也绝不导入插件。
- **内核不支持，就修内核。** 在同一个 pull request 中把共享概念泛化，然后在其上构建专业逻辑。不要在插件或工具里绕过缺口。给 issue 打上 `kernel gap` 标签。
- **到处都用带类型的单位。** 数量从 `@permitzip/bim-units` 携带单位种类。不允许裸数字跨越包边界。
- **性能即特性。** 说出你的变更触及的热点路径，以及它在 250,000 和 1,000,000 个构件（element）下的预算。使用增量更新和索引读取。热点路径上不做全模型扫描。改造前后都要测量。绝不为了变绿而抬高预算。
- **棘轮只降不升。** 有些测试统计数量：内核中的专业术语词数、导入环、层违规。数量只能下降，绝不能上升。当你的数量下降时，在同一个 pull request 中下调基线。
- **开放值列表。** 存储的 id 保持开放字符串：读取端保留它不认识的值，写入端严格。新版服务器绝不能让旧版浏览器失效。

## 边界规则

- **许可证。** 每个包都带有 `LICENSE` 文件和 `package.json` 中的 `"license": "Apache-2.0"`。由 lint 强制执行。
- **依赖。** 不要添加对闭源代码或传染性代码（GPL、AGPL、LGPL 等）的依赖。文件级传染如 MPL-2.0 只允许作为未修改的依赖，且必须列入 `NOTICE`。任何新增的第三方声明都要在同一个 pull request 中加入 `NOTICE`。
- **不得复制文本。** 除非其许可证允许且你说明来源，否则不要粘贴标准、厂商目录或其他软件中的代码、表格或文字。用你自己的话写出公式和引用。
- **不得含客户数据。** 绝不提交真实项目、客户、地址、图纸或模型。使用合成建筑（"Sample Warehouse"、`demo-site`）。例外：`benchmarks/` 下的基准测试可以在开放数据许可证下使用公开招标建筑，需链接公开来源，不复制招标图纸，并附"非施工用途 / 非竣工记录"声明。
- **不得含密钥。** 绝不提交密钥、令牌或口令。密钥扫描在每次推送时运行。

## 统一外观：共享主题与组件

编辑器和 `apps/` 下每个应用中的每一屏，都用 `packages/bim-ui` 中的组件和主题绘制：`Button`、`Card`、`Input`、`Badge`、`Alert` 等，只由 `--mutiny-*` 主题变量着色（浅色、深色和计算机设置）。不要手写控件，不要十六进制色或内联颜色样式，不要自带独立调色板的样式表。如果某屏需要 bim-ui 缺失的基础组件，在同一个 pull request 中为 bim-ui 添加它。评审前检查浅色和深色。打印图纸保持白底黑字。编码代理的详细说明见 [AGENTS.md](AGENTS.md)。

## 工程计算需要持证评审

添加或修改工程计算、规范条文、规格选定方法或设计默认值的变更会打上 `needs licensed review` 标签。只有该专业的持证专业人士评审通过后才能合并。每项计算都必须：

- 说明所依据的方法或规范条文；
- 每个输入和输出都带单位；
- 标注需要在许可工作中核查的内置值；
- 在其测试中包含一个完整算例。

## Pull request

1. 除小修小补外，任何较大的工作都先开 issue，以便我们就方案达成一致。对内核变更，这能省下大量返工。要接手已有 issue，在上面评论 `/claim`（参见 [认领 issue](#认领-an-issue)）。
2. 保持 pull request 小而聚焦。一个 pull request 一个想法。
3. **开放 pull request 上限：** 默认每人 **3 个 ready for review**、**3 个草稿** 和 **5 个总量**。按 [扩展上限](.github/pr-governance.json)，`5hyycjb77y` 和 `ReverseZoom2151` 每人可拥有 **6 个 ready for review**、**6 个草稿** 和 **10 个总量**。两套上限都排除了 2026 年 12 月 7 日 00:00 UTC 之前打开且仍为草稿的草稿。维护者和机器人不受限制。队列上限不改变评审或合并权限。把投机性的或堆叠中的工作分支留在你的 fork，直到先前的 pull request 落地。超过此上限新开的 pull request 会被自动关闭并附说明，使评审队列保持可管理。
4. 填写 pull request 模板，UI/3D/图纸变更附截图或片段，脚本/计算变更附验证输出。
5. 在把 pull request 标记为 **Ready for review** 之前，确认：
   - 每个 commit 都已签署（`git commit -s`）；
   - 本地检查通过（`npm run typecheck`、`npm test`、`npm run lint`）；
   - 你添加或更新了没有你的变更就会失败的测试；
   - 你说明了变更触及的任何性能预算；
   - 功能类 pull request 把能力接入 Showcase 项目（`npm run demo`），与 `@permitzip/bim-script` 统一（`npm run docs`），并在本地运行的 `bim-devserver` 和本地 `mutinybim-mcp` 服务器上运行脚本 API，验证端到端行为。

   一个有用的回归测试能证明 bug 并防止误报。`packages/bim-lint/__tests__/wall-junctions.test.ts` 中的 missing-wall-base 测试（`describe` 块 "explicit wall base attachments in default lint (#561)"）就是一个例子：它们在 Level 2 上建一面带显式板支撑的墙（`baseSurface: { to: "floor", elementId: "slab" }`），旁边是一面自动选择底部的墙。对照断言期望完全没有发现，这样自动选底和有效的跨层目标就保持清晰：

   ```ts
   const m = buildBase();
   expect(check(m.head)).toEqual([]);
   ```

   然后测试删掉显式支撑，并期望那面墙恰好有一条警告，位于墙起点，墙本身不动：

   ```ts
   m.ok({ type: "delete_elements", ids: ["slab"], policy: "disconnect" });
   expect(check(m.head)).toEqual([
     expect.objectContaining({
       rule: "wall-junction-base-target",
       severity: "warning",
       elementIds: ["slab", "wall"],
     }),
   ]);
   ```

   开发中可以只跑那个文件：

   ```bash
   npx jest --runInBand packages/bim-lint/__tests__/wall-junctions.test.ts
   ```

   （由该文件中的测试缩写而来；完整版还断言删除后墙构件本身不变，以及发现的位置。）
   注意：DCO 和 proof-pack 等快速检查在草稿上运行，而重量级的 CI 任务（单元测试、Docker 构建、性能门控）在 pull request 标记为 **Ready for review** 后自动运行。
6. **两阶段评审：** ready 状态的 pull request 上 CI 变绿后，一位受信任的评审者、领域所有者或专业负责人进行评审（参见 [GOVERNANCE.md](GOVERNANCE.md) 和 `.github/pr-governance.json`）。他们的批准把 pull request 移入 `ready-to-merge`，等待维护者最终评审和合并（或针对 `.github/CODEOWNERS` 中拥有的范围化基准领域的直接同侪合并）。
   fork pull request 的说明：GitHub 对来自 fork 的 PR 使用只读令牌运行 `pull_request_review`，所以 `needs-review` 在你提交批准后可能不会立即翻转为 `ready-to-merge`。确认你的评审出现在 PR 上、覆盖最新 commit、CI 已变绿——标签在下一次扫描时同步（或合格评审者评论 `/ready` 时立即同步）。不要为了改标签而重复提交评审。
7. **陈旧 pull request：** 7 天无活动的 pull request 会收到 check-in 通知和 `stale` 标签。草稿 pull request 在通知后 7 天关闭（共 14 天闲置）；ready pull request 在通知后 23 天关闭（共 30 天闲置）。打上 `ready-to-merge`、`needs licensed review` 或 `keep-open` 标签的 pull request 不在其列。
8. 由维护者合并。我们使用 squash 合并并保持线性历史。唯一的例外是 proof 规则：改动 Civil 插件代码的 commit 不得改动 `packages/bim-kernel`。插件所需的内核变更先单独一个 pull request（或更早的 commit，用 rebase 而非 squash 合并）。

## 标签

| 标签 | 含义 |
| --- | --- |
| `good first issue` | 范围清晰的入门任务。 |
| `help wanted` | 我们欢迎贡献者在此参与。 |
| `claimed` | 有人正在做。评论 `/claim` 认领一个开放 issue。 |
| `needs check-in` | 一个已认领的 issue 在等进度更新。 |
| `needs-review` | ready-for-review 的 pull request 在等评审者。 |
| `changes-requested` | 评审者要求修改；在等作者。 |
| `ready-to-merge` | CI 变绿且评审者已批准；在等维护者最终合并。 |
| `wip-limit` | 作者超过了每人的开放 pull request 上限。 |
| `stale` | pull request 近期无活动，除非更新否则将关闭。 |
| `keep-open` | 使 pull request 免于自动陈旧清扫。 |
| `needs licensed review` | 需要该专业的持证专业人士评审。 |
| `kernel gap` | 必须在共享内核中修复，而不是在插件里绕过。 |
| `discipline: architecture` · `structural` · `civil` · `fire protection` · `mechanical` · `electrical` · `plumbing` | 它服务的专业工种。 |
| `area: kernel` · `add-on` · `scripting` · `sheets` · `viewer` · `model-server` · `docs` · `perf` · `benchmarks` | 它触及代码的哪一部分。 |

## 认领 issue

你不需要被加进本仓库就能参与 issue。fork 仓库、打开 pull request，并提及该 issue（`Closes #123`）。

如果你希望 issue 分配给你，让别人知道它在进行中：

1. 留一条评论，其中以独立词汇出现 `/claim` 或 `/take`（例如 `/claim I'll take this`、`happy to /take this`，或 `I can do it /claim`）。一个 GitHub Action 会把你设为 assignee 并加上 `claimed` 标签。裸的 `take`（整条评论，别无其他）同样有效；在较长的散文中它会被忽略，所以 "take a look" 不会认领。代码片段、围栏代码块或引用回复行（`> …`）中的命令被忽略，路径如 `foo/claims` 不算。如果一条评论同时包含认领和释放（`/unclaim` / `/release`），机器人会请你澄清，不做任何事。
2. 在一周内打开草稿 pull request，或评论一条简短的 check-in（你做了什么、何时预期有 PR）。
3. 如果一周过去仍无 check-in、也没有与该 issue 关联的开放 pull request，机器人会评论询问进展并加上 `needs check-in`。再过三天，如果仍无 check-in 或关联 PR，机器人会取消你的 assignee 并重新开放 issue。

请同时最多认领两个 issue。如果你无法继续，请评论 `/unclaim`（或 `/release`），让其他人接手——这些命令也可以出现在评论中任意位置，规则同上（代码/引用除外）。

已有 assignee 的 issue 保留给该人，除非他们 unclaim 或维护者重新分配。维护者可随时分配或取消分配。

一条 `/claim` 评论就足以让 GitHub 允许分配，即使你不是协作者。被分配不等于写权限；你仍然从 fork 工作。

## 文档

两类，彼此分开：

- **手写：** `docs/` 中的指南。像编辑任何其他文件一样编辑它们。
- **由代码生成：** `docs/reference/` 和 `llms.txt`（脚本套件、编辑命令、calcs、pack 读取、插件和工具服务器工具）。绝不手改。修改它们所读取的代码，然后运行 `npm run docs` 并提交结果。当它们过期时 `docs-current` 测试会失败。

`tools/docs-site` 从两者构建文档站点（在该文件夹内 `npm install && npm run build`）。它有自己的依赖和 lockfile，与引擎分开。

## 写作风格

错误信息、标签和文档面向使用软件的人。用平实的话说明发生了什么、下一步做什么。"Leg 3 is 0.5 ft long, but the elbow there needs 1.2 ft" 好过 "invalid geometry"。

## 问题

开一个 discussion 或 issue。
