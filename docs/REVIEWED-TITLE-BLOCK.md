# 已审核图框绑定

使用相互独立的项目编号与合同编号。项目编号标识图纸项目。合同编号标识协议，且不能替代项目编号。一份已审核（reviewed）的配置档案（profile）同时具备这两个值、一个项目名称、所选元数据源的 SHA-256 引用，以及针对每个相关图纸专业的显式签名栏分配。配置档案是本地操作员的断言，不是证书、权限授予，也不是对其他文件的自动更新。

`documents.bindReviewedTitleBlock` 可以为一个选中的、尚未出图（unissued）的原生图纸、封面或索引设置这三个标识符。通过常规的脚本预览与应用流程来运行它。它拒绝修改带有修订记录（revision record）的图纸、没有精确已审核分配的专业，或没有图纸数据槽位的图框库（library title block）。它不会填充任何签名、印章、检查人或工程师姓名。Showcase G-025 图纸和 `reviewed-title-block` 示例使用合成标识符。

对于已有的接收或盖章 PDF，运行**只读**的本地比对。它永远不会更新该 PDF。`original.pdf` 参数是实际文件，而请求会提供其精确的 `sha256:` 摘要。下面的示例只说明请求的形状。使用前请替换两个摘要。

```json
{
  "profile": {
    "status": "reviewed",
    "source": { "id": "reviewed-metadata", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000" },
    "projectName": "Synthetic design",
    "projectNumber": { "kind": "project_number", "value": "P-SYN-125" },
    "contractNumber": { "kind": "contract_number", "value": "AG-SYN-462" },
    "disciplines": [
      { "discipline": "general", "signatures": [
        { "field": "engineer_name", "expectation": "not_applicable", "reason": "Administrative cover only" }
      ] },
      { "discipline": "mechanical", "signatures": [
        { "field": "engineer_name", "expectation": "required" },
        { "field": "seal_statement", "expectation": "required" }
      ] }
    ]
  },
  "discipline": "general",
  "pdf": { "id": "author-cover", "origin": "received_pdf", "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000", "page": 1 },
  "regions": [
    { "field": "project_name", "region": { "left": 0.8, "top": 0.20, "right": 0.98, "bottom": 0.24 } },
    { "field": "project_number", "region": { "left": 0.8, "top": 0.25, "right": 0.98, "bottom": 0.29 } },
    { "field": "contract_number", "region": { "left": 0.8, "top": 0.30, "right": 0.98, "bottom": 0.34 } },
    { "field": "engineer_name", "region": { "left": 0.8, "top": 0.35, "right": 0.98, "bottom": 0.39 } }
  ]
}
```

```sh
mutiny title-block-review original.pdf --expect review.json
```

每个区域（region）是以页面左上角为基准、以小数表示的互不重叠的值单元格（value cell）。请选取值，而不是值旁边的标签。比对会报告所命名字段的匹配、不匹配和未被观察到的单元格。视觉上缺失的签名需要人工审核。该命令能判断所选单元格是否没有**可选文本**或包含占位符，但无法判断手写签名、图片、印章或数字签名是否存在或是否有效。没有可选文本的 PDF（包括整页扫描件）需要单独的人工审核。`stamped_pdf` 标签记录的是操作员的分类，而不是身份认证。未出现的单元格不计为空白字段例外。
