# 对比技术机房的平面布置是否合适

打开合成的 Showcase 图纸 **Q-211, Technical Room Plan Fit**（技术机房平面布置校核）。更宽和更紧的原生校核区域共享同一设备、同一朝向、同一命名的回风口（return inlet）和同一图纸依据。它们不会被添加为已占用的空间。`technical-room-fit` 工作脚本改用两个命名的原生空间。

使用现有的脚本工具包。声明脚本所需的模型种类，包括 `part`、`space`，以及选中的图纸记录（`sheet`、`view` 或校准后的 `drawing_underlay`）。

`documents.technicalRoomFit(ctx, input)` 接受一个已放置的 `equipmentId`、一个共同的 `drawingBasisIds` 列表、显式选中的 `inletIds` 和 `clearanceIds`，以及两个互不相同的 `{ name, regionId }` 选择。每个区域都是设备所在楼层上的原生空间，或明确勾勒出的 `firm:fit_review_region` 区域。在脚本的读取中加入 `zone` 以供校核区域使用。报告保留共享的模型修订号、源和类型固定（pin）、朝向、进风口位置、平面占地和原生净空包络（clearance envelope）。

报告对每个被检查的项目给出 `inside_plan`、`crosses_plan` 或 `unmeasurable`。即使所有角点都在区域内部，它也能检测出穿过包络的凹口。占地是现有的保守平面边界包络，而不是精确的实体几何。一个开放的、未测量的、多房间的或楼层错误的区域，以及缺失的服务包络，永远不会算作通过。图纸用于识别共同的依据，而不是外部字节的校验或自动比例校准。

不从一个规范推断任何数值，也不批准任何布置。净高、障碍物、通行和设备拆除、服务管线的走向以及规范审批，都不在这份仅限平面的报告范围之内。
