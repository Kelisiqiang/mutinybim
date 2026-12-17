# 从一个已保存模型准备两种复核变体

当所有者（owner）与提交方（submission）需要不同的图纸页，或刻意不同的平面内容时，使用这个本地预览功能。它既不签发、也不发布、不共享或签署任何一种 PDF。既有图纸集（drawing-set）签发流程与审批规则保持不变。

在 Showcase 中打开常规图纸（General sheets）**G-903, Variant review source** 和 **G-904, Variant owner appendix source**。它们都是合成来源，不是已签发图纸集。`issue-variants` 脚本示例起草了同类复核来源，并报告两次预检（preflight）以及你可以复用的选择 JSON。它无法从代理的工作切片打印、钉住整个模型、批准或签发。

1. 通过你平常的本地模型流程保存一份完整的模型文件。
2. 运行 `mutiny variants pin <model.json>` 并保留所报告的 `snapshot` 摘要（digest）。
3. 复核两份正向包含清单（positive inclusion lists）。将其保存为一个 JSON 数组，文件名为 `variants.json`。
4. 使用保留的确切摘要，向新的本地目录执行准备。

```sh
mutiny variants prepare <model.json> --spec variants.json --snapshot sha256:<retained-digest> --out <new-directory>
```

数组中每一行命名一个小写的公开 `id`、`name`、`projectLabel`、显式 `monochrome` 以及有序的 `sheets`。两种变体需要不同的 ID 与名称。图纸行命名确切的原生 `sheetId`、公开 `number` 与 `title`，以及 `views`（零或一条记录，含 `viewportId`、公开 `title` 和选定的 `wallIds`），还有要携带的确切 `noteIds`。空的选择不等于全部。仅含备注的页面可以拥有空的 `views` 数组。使用脚本报告的 JSON 作为一个现成的起点。

每个 `out/<id>` 目录只包含 `review.pdf` 和 `receipt.json`。回执（receipt）命名同一源修订版与快照摘要、实际页数（以编号条目计）、打印选择、页面外观摘要，以及确切的 PDF 字节数与哈希。任一回执都不会列出它的同级变体或缺漏的内容。不要把父目录发送给任何一方受众。这些回执标识的是复核制品，而不是发布它们的授权。

支持预览的内容范围刻意收窄。每页一张平面楼层图（level floor plan）可以在其矩形视口中显示选定的直线、无剖面（unprofiled）墙体；或者一页只显示选定的静态图纸备注。备注只携带纯文本与基本字体标志。关联的背景、明细表（schedule）与其他动态表格、视图模板、旋转/阶段相关的裁剪、自定义图框（title block）、图片和丰富的备注几何都不受支持。不受支持的选择会失败关闭（fail closed）。未被选中的源内容不会出现在为该页投影的模型中。未选中的图纸、视图、几何、原生图框字段和备注都不会进入写入器或下载的元数据。

正向清单不是内容分类。请阅读所选文本，并在决定分发内容前检查实际 PDF。本流程不声称所选备注对其受众是安全的，也不替代受众特定的内容预检（audience-specific content preflight）。
