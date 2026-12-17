# MutinyBIM 的发布流程

`packages/` 下的每一个包以及模型服务器（`services/bim-authority`）共用同一个版本号，并一起发布。

每一次 CI 通过的合并到 `main` 都是一次发布。发布工作流（`.github/workflows/release.yml`）会给该提交打上 `v<version>` 的标签并创建一个 GitHub Release，其中包含自动生成的说明；没有人手动打标签。

- **版本号**比最新的 `v*` 标签高一个补丁号。要发布 minor 或 major 版本，在拉取请求中运行 `npm run release:version -- <version>`（例如 `0.3.0`）：它会把每个包的版本号以及两个 lockfile 中的版本号都设为该值，合并即发布该版本。git 中的清单（manifest）保留的是最后一次手动设定的版本号；标签才是每次发布的实际版本号。
- **一个提交只被发布一次。** 对已打标签的提交重跑不会产生任何效果，而不在 `main` 上的提交会被拒绝。
- **手动方式**，维护者仍可以向 `main` 推送标签 `v<version>`，或在某个提交上运行该工作流（Actions → Release → Run workflow）。

发布是一个开关：仓库变量 `MUTINYBIM_PUBLISH`（Settings → Secrets and variables → Actions → Variables）。在它为 `true` 之前，一次发布只有标签和 GitHub Release。当它为 `true` 时，工作流还会执行发布，并且只使用它自己的短期令牌：

- 把 `@permitzip/bim-*` 包和 `@permitzip/bim-authority` 发布到 GitHub Packages（`https://npm.pkg.github.com`）；
- 发布模型服务器镜像 `ghcr.io/permitzip/mutinybim-authority:v<version>`。

两者在仓库转为公开之后都会携带 GitHub 的构建证明（attestation）：`gh attestation verify <file or oci://image> --repo permitzip/mutinybim`。重跑会跳过已发布的版本，发布失败则不打标签，因此下一次运行会再次尝试同一版本。

## 安装这些包

GitHub Packages 只向已登录的用户提供 npm 包，即使是公开的包也是如此。把 `@permitzip` 作用域指向它，并使用一个具有 `read:packages` 权限的 GitHub 令牌：

```ini
@permitzip:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

这些包附带 TypeScript 源码（`exports` 指向 `src/*.ts`）。请用支持 TypeScript 的工具打包（Next.js `transpilePackages`、esbuild、Vite、`tsx`）。

在仓库转为公开之后，镜像无需登录即可拉取（工作流创建的包会继承仓库的可见性；首次发布后请检查 Package settings → visibility）。
