# 检查跨两个保存场地框架的碰撞

`mutiny site-clashes` 比较两个保存模型快照中选定的原生构件（body）。它只重新打开你选定的两份确切文件。两者必须声明相同的保存投影 CRS、水平与垂直基准，以及比例为 1 的单位。该检查使用它们的保存原点与真北（true north），把两组几何都表达为第一个模型的本地毫米。它不重新投影，也不验证测量是否准确。

```sh
mutiny site-clashes architecture.model.json structure.model.json \
  --first-sha256 "$ARCH_SOURCE_DIGEST" --second-sha256 "$STRUCT_SOURCE_DIGEST" \
  --first-ids wall-a,wall-b --second-ids beam-a,wall-c --search-mm 100 --json
```

请以 `sha256:<小写十六进制>` 的形式提供每个文件的保存字节哈希。所选元素 ID 限定在其来源模型范围内。同一个 ID 可以出现在两个不同的模型中。报告会同时给出两个模型 ID、原生 revision 与确切的文件哈希。

报告区分三个层级的证据：

- **原生实体（solids）**：适用于受支持的普通墙体（plain walls）以及平直、等高的矩形风管（ducts）。这些可以报告实测的重叠深度，或所选搜索距离内的最近间隙。
- **仅边界（bounds only）**：适用于其他受支持的边界，包括带洞口的墙体。其邻近性只是待审查的候选，不是碰撞（clash）结论。
- **不可用（unavailable）**：当所选构件缺失或无法读取时。

搜索只覆盖具名元素与距离。任何结果——包括空的候选列表——都不是净距（clearance）证书。该命令从不修改模型、打开其链接文件或添加问题。

使用 --section-z-mm 可标记哪些来源边界触及第一个模型本地坐标系中的水平面。报告保留完整的候选列表与测量值。此视图不裁剪构件，也不证明该标高上的实体相交。来源边界与省略原因会与带版本的元素 ID 一起列出，用于定位观察。
