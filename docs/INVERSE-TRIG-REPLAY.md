# 反三角部分公式脚本的实时回放

2026 年 12 月 7 日，一个全新的 `showcase-demo` 服务了图纸 **G-439 · Inverse Trig Part Formulas**。当 y 保持为 1、x 从 1 变到 −1 时，射线从右上转向左上。渲染出的标签读作 `atan2(1, 1) = 45°` 和 `atan2(1, -1) = 135°`。射线与标签读的都是已放置零件的计算方位角。

| 实时 MCP 步骤 | 观察到的结果 |
| --- | --- |
| 发现 | `bim_script_reference({})` 列出了 `inverse-trig-part-formulas`。按名称请求它，返回了精确匹配的 [示例源码](../packages/bim-script/examples/inverse-trig-part-formulas.ts)。 |
| 检查与预览 | `bim_check_output` 返回零项发现。`bim_run_script` 在修订版 1931 上预览了五次创建。预览前后两个新实例 ID 均不存在。开发服务器记录到零次提交。 |
| 应用 | `bim_apply_output` 收到了预览中未变过的 `apply_with.args`。它在一个提交中保存了类型、两个实例、一张筛选后的明细表和一条来源备注。修订版推进到 1932，零次驳回。 |
| 回读 | 一个新的 MCP 客户端用 `bim_query_elements` 查询两个实例 ID，并在修订版 1932 上返回了它们求值后的参数值。 |

| 已保存的实例 ID | `atan2(y, x)` | `asin(0.5)` | `acos(0.5)` | `atan(1)` |
| --- | ---: | ---: | ---: | ---: |
| `inverse-trig.atan2-q1` | 45° | 30° | 60° | 45° |
| `inverse-trig.atan2-q2` | 135° | 30° | 60° | 45° |

数值显示到最近的整数度。原始一元回读为 30.000000000000004 和 60.00000000000001。取得的源摘要为 `sha256:7c62065f1e48d8c724f159d65beeb26b84a7e0faf5b629219726d3ed5d38f4c5`。本次预览返回的输出哈希为 `sha256:381074e260c02ceb78aa3f83a7abf0b377a53d754acc1a8eb8c5c4def55a6965`。

## 重复这些检查

```sh
npm run example -- inverse-trig-part-formulas
npm run docs:check
npm test -- --runInBand --runTestsByPath packages/bim-sync/__tests__/parts-older-page-protocol.test.ts
```

要复现实时回放，请在两个独立的终端中分别启动 Showcase 与 MCP。

```sh
BIM_DEV_BIND_HOST=127.0.0.1 BIM_DEV_PORT=3216 BIM_DEV_SHOWCASE_COPIES=0 BIM_DEV_SHOWCASE_PROPOSALS=0 npm run demo:showcase
```

```sh
node packages/bim-mcp/bin/mutinybim-mcp.mjs --http --host 127.0.0.1 --port 3346 \
  --model-server ws://127.0.0.1:3216/sync --model showcase-demo --approve auto
```

将一个 MCP 客户端连接到 `http://127.0.0.1:3346/mcp`。请求 `bim_script_reference({ example: "inverse-trig-part-formulas" })`，针对 `model_id: "showcase-demo"` 预览返回的源码，并把该次运行的 apply 参数原样传回。再从新的会话中查询表中两个 ID。开发服务器的 `/metrics` 端点在每个步骤报告修订版与提交数。
