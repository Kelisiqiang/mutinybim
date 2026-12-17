# IFC4X3_ADD2 中的 authored 玻璃

门窗或带玻璃门扇上的玻璃属性按 authored 状态存储与交换。一项评级可能挂在类型上，也可能在单个构件（occurrence）上覆盖该类型。MutinyBIM 不计算评级、不在各项光学参数之间互相推断、不从标签推断材料，也不会向空洞口添加属性。

| 属性归属 | 含义 |
|---|---|
| [Pset_DoorWindowGlazingType](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/Pset_DoorWindowGlazingType.html) | 仅玻璃本身。玻璃层数、各层厚度、气体层、颜色、四项构造标志、可见光与太阳光性能参数、遮阳系数、SHGC 以及分季节 U 值。 |
| [Pset_WindowCommon](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/Pset_WindowCommon.html) 或 [Pset_DoorCommon](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/Pset_DoorCommon.html) | 整个洞口。整体传热系数，以及 authored 的玻璃面积与洞口总面积之比。 |

归一化后的比值接受 authored 为零的值，且 authored 的布尔 false 与"缺失"是不同的概念。厚度、层数、传热评级和玻璃面积比必须为正值才能发布为标准字段。缺失的评级不等于零。单位无法判定的外来值不会被复制；U 值的单位必须能由各部分推导出 W/(m²·K)，而不是仅仅带有传热系数标签。对于已显式断言但不可用的构件字段，其余独立 authored 的值仍然可用。

## 平开门几何

**带玻璃门扇**（`architecture.glazed_leaf`）设置控制左开或右开单扇平开门的 3D 门扇。其 IFC 属性为 `MutinyBIM_Architecture.GlazedLeaf`。它独立于上述各项评级。

在转换过程中，显式取值优先，包括 false。若无显式取值，导入器会识别一种直接样式的透明矩形拉伸体，其四周被不透明构件包围。门扇的跨度必须至少达到门体宽度与高度的一半，且对侧边距相差不超过两倍。无法读取或含义不明的样式、实体背板（solid backing）以及偏移的侧亮（sidelight）都不构成玻璃的证据。

原生门采用标准门框与门扇尺寸。导出时只写入一个 `IfcDoor`，带不透明门框构件和单独样式的门扇。源 RGB、精确透明度以及各构件（rail）的尺寸不会被保留。不从该几何计算任何热工或采光评级。
