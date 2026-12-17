# 检查原生墙体与门的一致性（parity）

本地一致性（parity）夹具以一个合成楼层（level）从 revision 0 开始。它对比编辑器输入命令、一套具备相同服务端功能集的独立 kit 运行器，以及实际的核心 MCP 检查、预览与应用。它不使用模型提供方、基准保留集（benchmark holdout）或计分的代理运行。

    npx jest --runInBand --runTestsByPath tools/mutinybench/__tests__/native-architecture-parity.test.ts

绘制一条长 16 英尺的墙体，并在其起点起 6 英尺处居中放置一扇 36 英寸的门，必须产生预期的原生 ID、尺寸、宿主（host）与标记（mark）。生成的 IFC 与固定的项目元数据和时间戳在字节上完全一致。报告还会独立检查：洞口（opening）的 void 与 fill 关系是否存在、预览是否不保存、以及被接受的变更是否恰好推进一个 revision。

过宽的门必须被拒绝而不能编辑。编辑器必须扣留该命令并提示适配（fit）失败。运行器与 MCP 都必须返回内核（kernel）拒绝原因与宿主 ID。额外的控制项覆盖墙体任一端精确的小数位置（station）。编辑器鼠标输入可以夹取（clamp）到有效位置；而脚本中显式指定的距离不会被悄悄移动。

本夹具检验的是编辑器实际的输入与命令逻辑，而不是浏览器像素拾取（pixel picking）。它不主张链接模型（linked-model）、路由（routing）或一般性的 IFC 一致性。
