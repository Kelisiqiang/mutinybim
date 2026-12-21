# 治理

MutinyBIM 由 PermitZIP 与其贡献者共同维护。本页说明谁决定什么，以及这些安排如何变化。

## 角色

**贡献者。** 任何提交 issue、评审 pull request、撰写文档或提交代码的人。每个 commit 都带有 DCO 签署。

**评审者（Triage）。** 被邀请使用 GitHub 内置 `Triage` 仓库角色的受信任贡献者，他们帮助保持 pull request 队列流转，但不直接持有对 `main` 的合并权限。仓库上具有 `Triage`（或更高）访问权限的任何人都被 triage 工作流自动识别；可选的按路径自动分配配置在 [`.github/pr-governance.json`](.github/pr-governance.json)。评审者：

- 分诊 issue 和 pull request（打标签、去重、陈旧检查）；
- 评审 pull request 是否符合基石合规性、脚本/展示一致性、测试和清晰度；
- 批准 pull request，将其移入 `ready-to-merge` 供维护者最终评审和合并（或要求修改并给出明确反馈）。

深思熟虑的代码评审与已合并的 pull request 一样，都是对项目的有效贡献。

**维护者。** 核心团队。维护者：

- 评审和合并 pull request；
- 批准对共享内核（`packages/bim-kernel`）、同步层（`packages/bim-sync`）、模型服务器（`services/bim-authority`）、CI 工作流和 lint 配置的每一项变更；
- 保持插件契约稳定且版本化；
- 分诊 issue 和安全报告；
- 酌情关闭、锁定或删除 issue、discussion 和 pull request。

发布时，维护者是 PermitZIP 的 MutinyBIM 团队。当前名单在 [`.github/CODEOWNERS`](.github/CODEOWNERS) 中。

**专业负责人（Discipline leads）。** 与维护者共同拥有某个插件的持证或有经验的专业人士，例如 `packages/bim-pack-structural` 的结构负责人。负责人将从创始贡献者中产生，并列入 CODEOWNERS。一位专业负责人：

- 与维护者一起批准对其插件的变更，凡触及共享契约的变更由维护者共同批准；
- 评审其专业中打上 `needs licensed review` 标签的 pull request，或指定一位会这么做的持证评审者；
- 帮助决定其专业工种需要从共享内核获得什么。

**领域所有者（基准与评测）。** 在 [`.github/CODEOWNERS`](.github/CODEOWNERS) 中共同拥有某个受限非引擎目录的受信任贡献者（目前是 `benchmarks/station-9/` 和 `tools/mutinybench/`）：

- CI 通过后，对严格限定在其所拥有目录范围内的 pull request 进行同侪评审并合并（GitHub 会阻止自批准）；
- 任何同时触及 `packages/`、`services/`、`apps/`、`.github/` 或根清单的 pull request，仍需在 `* @keneek` 下获得维护者批准。

## 决策方式

- **公开进行。** 决策在 GitHub issue 和 pull request 中作出，任何人都可以日后阅读其推理。
- **先求共识。** 大多数变更在评审中解决。评审者解释异议并提出前进方向。
- **共识破裂时**，由维护者决定。对于插件，维护者与该插件的专业负责人共同决定。
- **内核优先。** 在内核中添加专业逻辑，或在插件中绕过内核缺口的变更会被退回。修复办法是泛化内核（参见 [CONTRIBUTING.md](CONTRIBUTING.md)）。
- **破坏性变更** 对插件契约、存储的模型格式或同步协议，需要在 issue 中提交书面提案，并在写代码前获得维护者批准。

## 成为维护者或专业负责人

没有固定配额。我们寻找那些在数月间：

- 落地了优秀的 pull request，并认真评审了他人的工作；
- 遵守基石规则和边界规则；
- 帮助了其他贡献者；
- 就专业负责人而言，在相应专业中展现出专业判断的人。

任何维护者都可以在私下的维护者讨论中提名某人。由现有维护者决定。新维护者和负责人通过 pull request 加入 CODEOWNERS。

退出的维护者转为 emeritus 状态。他们可以通过提出请求回归。

## 本文档的变更

治理变更通过 pull request 作出，并由维护者批准。
