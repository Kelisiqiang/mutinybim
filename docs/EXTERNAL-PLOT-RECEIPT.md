# 检查外部作者 PDF 图纸

图纸集打印与发布命令为从原生 MutinyBIM 模型渲染的文件保留回执。本地 `plot-receipt` 命令检查外部作者的原始 PDF。它绝不渲染 MutinyBIM 图纸、不更改发布、也不认证图纸正确。

为 1 基页准备审查文件。以预期显示方向提供纸张宽与高，并带尺寸公差。使用可见页面左上角的分数选取标题栏矩形。指定用于图号、标题和修订的准确短语。给出图纸的预期比例以及两个唯一可打印控制标签之间已知的原模型距离。标签的 PDF 文本基线原点必须是约定的控制位置。不要把一个已打印的比例说明文字同时用作两个锚点。

```json
{
  "page": 1,
  "sheetNumber": "A-124",
  "paper": { "widthMm": 841, "heightMm": 594 },
  "paperToleranceMm": 1,
  "titleBlock": {
    "region": { "left": 0.6, "top": 0.7, "right": 1, "bottom": 1 },
    "numberText": "A-124",
    "titleText": "SYNTHETIC LEVEL PLAN",
    "revisionText": "REV R2"
  },
  "scale": {
    "denominator": 100,
    "modelDistanceMm": 10000,
    "firstLabel": "PLOT CONTROL A",
    "secondLabel": "PLOT CONTROL B",
    "toleranceMm": 0.5
  }
}
```

```sh
mutiny plot-receipt author.pdf --expect review.json --out author-plot-receipt.json
```

回执固定整个未变输入 PDF 的 SHA-256，并标识特定页面。它报告物理介质尺寸与可见裁切尺寸、确切的标题栏短语观察结果，以及计算出的与实测的控制距离。对于 1:100 下已知的 10 m，纸上预期间隔为 100 mm。如果实测间隔为 90 mm，即使 PDF 能打开、其打印标签写着 1:100、纸张仍是 A1，它也会返回 `needs_review` 并以代码 1 退出。较小或裁切过的页面也需要审查。即使页面需要审查，可选的 JSON 回执也会被保留。

审查只适用于选定的间隔与标题栏短语。它不从标签推断比例、不检查其他视口、不执行 OCR、也不建立图形在物理打印机上正确打印。缺失或含糊的文本锚点不计为测量。只有栅格图像、CAD 轮廓或不可提取文本的图纸需要人工审查或新的显式控制标记。摘要是内容标识符，不是签名或批准。

参见 Showcase 中的 G-024 并请求 `bim_script_reference({ example: "external-plot-review" })`。脚本只比较提供的测量值。本地命令才是观察原始 PDF 字节的地方。
