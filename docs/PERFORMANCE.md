# 性能

MutinyBIM 为 250,000 和 1,000,000 构件规模、且多人同时编辑的模型而构建。性能像正确性一样被检查：用会阻断变更的实测预算来检查。

## 预算

`docs/perf/mutinybim-budgets.json` 为每个实测操作保存一行：它的单位、作用域（进程内、浏览器、服务器）、缓存状态，以及 p50 和 p95 预算。它还保存**不变量（invariants）**——证明选择性加载与增量更新的确切限制（例如一次编辑会重写多少个构件）。

预算基于测量设定，且只会收紧。**永远不要为了得到绿色构建而放宽预算。** 如果你的变更变慢了，就修复热点路径；如果做不到，在拉取请求中说明原因，让维护者决定。

## 运行方式

```bash
npm run perf:bim:ci                 # 关卡：250k 合成建筑，以及 CI 运行的各套测试，每套 3 次
npm run perf:bim -- --suites=parts  # 日常开发只跑一套
npm run perf:suites                 # 构建满规模模型的性能测试，每个进程一个
npm run perf:suites -- --only=k9,o8 # 只跑其中一部分
```

`perf:bim` 在 `.perf-results/` 下写出 `results.json` 和 `report.md`。报告列出每一行，附预算、判定结果以及证明工作是增量的那些计数。

先关闭其他占用资源较多的程序；繁忙的机器会在报告中标记为 "noisy"。一次 250k 的运行需要约 4 GB 可用内存。

## 绝对预算与相对预算

时机只有在已知硬件上才有意义。

- **绝对（默认）**：每个计时都必须满足其预算，在 CI 中按 `ci.budgetFactor` 倍的预算执行。适用于参考笔记本级别或经过校准的运行器。
- **相对**（`MUTINYBIM_PERF_BUDGETS=relative`）：适用于速度会波动的共享运行器。不变量、大小（MB、KB）、计数以及同一次运行内的比值（"增量路径比全量路径快"）仍然会阻断。计时会按预算测量并报告，但不会阻断。

## 在 CI 中

**Perf gate** 工作流（`.github/workflows/perf-gate.yml`）在每次拉取请求和推送到 `main` 时运行。如果某个拉取请求没有触及 `packages/bim-kernel`、`packages/bim-sync`、`packages/bim-viewer*`、`packages/bim-editor`、`services/bim-authority` 或关卡本身，它会直接报告成功而不做测量，因此可以作为必需检查。

- 当仓库变量 `PERF_RUNNER` 设为经过校准的运行器标签时，来自本仓库分支的推送和拉取请求在那里以绝对预算运行。
- 未设置时，以及对所有来自 fork 的拉取请求，关卡以相对预算在 `ubuntu-latest` 上运行。

运行摘要显示关卡的完整报告；结果会作为 `perf-gate-results` 制品上传。
