# 比较两个保存的专业（discipline）里程碑

使用本地 `mutiny federation` 命令，在一个保留的（retained）和一个当前的审查里程碑上重新打开建筑（architecture）与结构（structure），或任何两个专业。它读取保存的模型快照，并分别报告计划工作（planned work）与观察到的现场条件（observed field conditions）。它从不写入这些模型，也不获取链接模型（linked model）。

## 准备里程碑

每个里程碑各从一个计划 JSON 开始。计划中命名共同的 `projectId` 与 `frameId`、唯一的 `milestoneId`，以及格式为 YYYY-MM-DD 的 `reviewedOn`。为每个里程碑保留两份保存的 `.model.json` 快照。它们的字节哈希必须是无前缀的小写十六进制 SHA-256。

`sources` 中的每个条目记录其稳定的来源 `id`、原生 `modelId`、原生 `revision`、`contentSha256`、`discipline` 与 `registration`。后者包含 `coordinateSetupId`、作为三个数字的 `translationMm` 以及 `rotationDeg`。请提供已经过审查的注册信息（registration），将它们纳入同一本地毫米坐标系。本命令不查找测量控制点，也不对坐标参考系做重新投影。

`members` 条目包含稳定的 `id`、`sourceId`、`elementId` 与 `state`（`linked`、`provisional` 或 `reviewed`）。已审查的条目包含 `reviewRef`。每个计划 `activities` 条目具有 `id`、`title`、`memberIds`、`start` 与 `finish`。每个现场 `observations` 条目具有 `memberId`、`date`、`state`（`not-started`、`in-progress` 或 `complete`）与 `evidenceRef`。如果没有已知的活动或观察，请使用空数组。

```sh
mutiny federation prepare retained-plan.json > retained.json
mutiny federation prepare current-plan.json --previous retained.json > current.json
```

改变来源的字节或放置位置会使其选定几何未变更的审查引用失效。请将这些成员标记为 provisional，或为新的审查提供引用。里程碑哈希绑定内容与顺序。它们不是签名，也不构成授权证明。

## 重新打开比较

按每个里程碑中 `sources` 的相同顺序提供模型路径。该命令会拒绝缺失或已变更的快照，包括被日期筛选隐藏的那一份。

```sh
mutiny federation compare retained.json current.json \
  --retained-first architecture-r1.model.json --retained-second structure-r1.model.json \
  --current-first architecture-r2.model.json --current-second structure-r2.model.json \
  --json
```

除非你提供一个共同的 `--date YYYY-MM-DD`，否则每个框架使用其里程碑的审查日期。在 `--mode coordination` 下会显示两个专业。`--mode planned` 显示进度表（schedule）显示正在进行或已完成的几何。`--mode observed` 只显示在该日期之前有"正在进行或已完成"工作观察的几何。计划的完成永远不会变成观察到的完成。JSON 收据包含模型定位（pins）、成员状态、引用证据与原生网格边界（mesh bounds）。它不会打开或验证证据引用。

添加 `--frame retained --out retained.glb` 或 `--frame current --out current.glb` 可得到可查看的 3D 文件。该命令拒绝覆盖已存在的文件。
