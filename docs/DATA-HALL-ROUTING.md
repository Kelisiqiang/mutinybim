# 审查数据大厅服务路由

`data-hall-route-review` 示例和 Showcase 图纸 M-152 展示了四个独立原生系统。冷却供回水使用现有的管道路由。数据托盘使用带显式壁厚的开式矩形截面。母线槽使用独立的封闭**协调包络**，而非导管、线槽或电力回路。

- 使用 `routes.along`，`domain: "profile"`，系统类型 `electrical.data_tray`。使用 `routes.openRect` 和类型化长度给出洞口的室外宽、高与厚。
- 对独立分类的母线槽包络使用 `domain: "profile"` 和系统类型 `electrical.busway_path`。使用 `routes.rect` 给出其室外宽与高。
- 这两条轮廓路径都可以绘制楼层直线、已注册的 90° 平面弯头以及同截面延续。背景模型连接、设备、分支、封头、过渡、升起、坡度或其他转向在此切片中没有受支持的轮廓路由。将不受支持的端头留空。较旧的服务器不接受这些新记录。

在显式路由成员及其确切系统上使用 `routes.reviewSelection`。该检查使用原生端口位置、互惠链接和路由验证，而非视觉邻近性。单独声明有意开放的端口。缺失、省略或分类不同的部件会使选择不完整。使用切片模型时，某个成员缺失意味着它未提供给审查，而非它从未存在。长度是相干米中的轴线长度，不是切割用料。清净距、容量、制造商备料长度、接头布置、通电连接、填充、加工制作和 IFC 回读是独立的检查。这里不对路由产品进行选型。

原生 IFC4.3 将托盘导出为 `IfcCableCarrierSegment/CABLETRAYSEGMENT`，其弯头导出为 `IfcCableCarrierFitting/BEND`。母线槽包络是 `IfcCableSegment/BUSBARSEGMENT`，带有用户定义的弯头包络。这些是独立的 IFC 系统成员资格与端口类型。管道保留其现有公称直径与材质输出。不要将此视为轮廓重导入支持或 IFC4 交换配置文件。[buildingSMART 载体段类型](https://ifc43-docs.standards.buildingsmart.org/IFC/RELEASE/IFC4x3/HTML/lexical/IfcCableCarrierSegmentTypeEnum.htm)、[电缆段类型](https://ifc43-docs.standards.buildingsmart.org/IFC/RELEASE/IFC4x3/HTML/lexical/IfcCableSegmentTypeEnum.htm)、[载体管件类型](https://ifc43-docs.standards.buildingsmart.org/IFC/RELEASE/IFC4x3/HTML/lexical/IfcCableCarrierFittingTypeEnum.htm)

尝试 `npm run example -- data-hall-route-review --out <新目录>`，或请求 `bim_script_reference({ example: "data-hall-route-review" })`。命名脚本使用现有的预览与批准流程。它不增加工具或批准模式。
