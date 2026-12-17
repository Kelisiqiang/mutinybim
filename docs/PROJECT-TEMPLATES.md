# 复用项目结构而不复用其数据

一份参考模板（reference template）包含阶段编号与号、可移植的文件夹路径、文档槽位、审核策略，以及对共享方法的精确引用。它不包含某个项目的历史记录、客户数据、访问凭据、私有笔记、源文件或模型几何体。不存在隐式的插件下载。

使用[工作示例](../packages/bim-script/examples/project-template-preview.ts)作为结构示例，或查看 Showcase 图纸 **Q-001** 上的模板。除非你另行应用可选的合成笔记图纸，现有模型保持不变。

```sh
mutiny template seal reference.json > sealed.json
mutiny template preview sealed.json --project pilot-a
mutiny template preview sealed.json --project pilot-b --optional survey
mutiny template scaffold sealed.json --project pilot-b --optional survey --root ./pilot-b
```

封存（seal）与预览（preview）只打印 JSON，不改变任何内容。脚手架（scaffold）只创建选中的空目录和一个新的 `workspace.json`。所选的根目录必须不存在。脚手架失败时结果是显式不完整的，而不是一个有效的工作区。它不会配置权限，也不会在另一个宿主（host）中创建模型。

一个可选但被停用的专业（trade）会在登记表（register）中保留其预留的交付物编号，但不会创建文件夹。其他专业和阶段的编号不会移动。方法（method）版本与模板版本以及每个新项目自身的证据相互独立。

要从一个已包含项目数值的工作区重新开始，仅提取其保留的引用。命令会重新校验模板摘要（digest），并丢弃工作区的其余部分。

```sh
mutiny template extract ./pilot-b/workspace.json > next-reference.json
```
