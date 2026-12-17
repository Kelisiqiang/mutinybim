# 比较两个具名保存的墙体版本

使用原生同步客户端的 `readSavedWallComparison`，对某个模型的已绘制（authored）墙体中心线生成一份有界、只读的收据。调用方选择参考（reference）与观察（observed）的保存版本 ID 以及墙体 ID。该辅助函数通过 Versions 所使用的同一个 `version_list` 解析这些名称，并向获得授权的模型服务器请求这些精确 revision 上的 `state_at`。它从不使用本地草稿（draft）或实时头（live head）的墙体或场地几何来进行比较。

```ts
import { readSavedWallComparison } from "@permitzip/bim-sync";
import { measure } from "@permitzip/bim-units";

const receipt = await readSavedWallComparison(connectedClient, {
  modelId: "sample-model",
  referenceVersionId: designSavedVersionId,
  observedVersionId: observedSavedVersionId,
  wallIds: ["wall-north", "wall-old-vestibule"],
  tolerance: measure("length", 10, "mm"),
});
const reviewJson = JSON.stringify(receipt, null, 2);
```

JSON 会同时给出两个保存版本 ID 与其 revision 编号、它们共用的场地基准（site basis），以及字段值与差异，并全部以规范化 SI 中的类型化长度表示。对于匹配的墙体，它分别比较存储的起点与终点，再加上平面中心线长度。所提供的容差（tolerance）是包含的（inclusive），且只适用于这三个量。它不是施工或验收标准。

只有当服务器在另一份保存 revision 中明确返回缺失时，墙体才被视为仅参考（reference-only）或仅观察（observed-only）。被省略或无法读取的记录不算缺失；记录 ID 不匹配、类型改变或记录版本不一致都不算匹配。位于同一位置但 ID 不同的墙体仍是两条独立的证据行。ID 匹配并不证明物理同一性，也不证明该 ID 在两次保存 revision 之间从未被复用。

请使用同一模型的两个不同的已注册 revision，且它们具有一致的自绘场地原点、朝向、具名投影 CRS、水平与垂直基准、投影单位与网格比例。如果任一保存基准缺失或有差异，审查即停止。本工作流不对测量数据做对齐、不重新投影、不比较其他模型、不测量 IFC 网格，也不证明现场条件。它只比较所提供的原生墙体 ID，不写入任何模型或文件变更。
