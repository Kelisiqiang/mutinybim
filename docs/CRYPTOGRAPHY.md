# MutinyBIM 密码学与后量子策略（Cryptography & Post-Quantum Policy）

> **紧急策略（2026 年 12 月）：** 与 **NSA 网络安全公告 PP-26-4956**（*Immediate Actions to Push Toward Post-Quantum*，2026 年 12 月 Ver. 1.0，EO 14412）及 **CNSS Policy 15（CNSA 2.0 / CNSA 1.0）**对齐。未在 CNSA 2.0 或 CNSA 1.0 中获批的算法——具体为 **`P-256` (`ES256`)、`Ed25519` (`EdDSA`)、`X25519`、`DSA` 和 `RSA-2048`**——**禁止用于新设计**，并将在现有面上立即进行整改。

## 范围：仅限已签发的记录图纸与正式交付物

在真实的 AEC（AEC，即建筑、工程与施工）实践中，持照专业人士对**已签发的记录图纸（record drawings）、正式计算书和已签署的工程报告**进行签署与盖章——**绝不**对实时、可编辑的 BIM 模型签署，也**绝不**对 Git 提交或拉取请求签署。

- **专业签署/盖章：** 仅适用于不可变的已签发记录交付物（已签发的 PDF 图纸集、封装的计算书包和正式工程报告）。
- **工作 BIM 模型记录：** 可编辑 BIM 模型（`packages/bim-kernel/src/authorship/`）上的作者、来源和审查记录是内部设计历史与质量保证（QA）归属信息——不是对模型的专业工程师（PE）签章。
- **Git `Signed-off-by`（`git commit -s`）：** 纯粹是 Apache-2.0 开发者原产地证书（DCO）贡献者声明——绝非工程印章或专业签署。

---

## 强制性算法规则（NSA PP-26-4956 / CNSA 2.0 及过渡期 CNSA 1.0）

| 用途 | CNSA 2.0 目标（首选） | 已获批的过渡期备选（CNSA 1.0——仅限 PKI/CA 根与旧硬件） | 禁止用于新代码（既不在 CNSA 2.0 也不在 CNSA 1.0 中） |
| --- | --- | --- | --- |
| **数字签名**（已签发的记录图纸、正式计算/报告交付物、密钥日志检查点） | **NIST FIPS 204 `ML-DSA-87`**（受限时可用 `ML-DSA-65` / `SLH-DSA`；软件/固件签名按 NIST SP 800-208 使用 **LMS/XMSS**） | **仅当浏览器/CA 硬件尚不支持纯后量子时**，使用 **ECDSA `P-384` (`ES384`)** 或 **`RSA-3072+`（"RSA 3K"）**，并与服务器端 `ML-DSA-87` 交叉签名配对 | 独立 `Ed25519` (`EdDSA`)、`ECDSA P-256` (`ES256`)、`secp256k1`、`DSA`、`RSA-2048` |
| **证书机构与信任根**（PP-26-4956 第 3 步） | 支持后量子的 CA 签发 `ML-DSA-87` 链 | 更新 CA/TLS 提供商时，验证 **`RSA 3K`（≥ 3072 位）** 或 **`P-384`** 作为最低基础根尺寸 | `RSA-2048`（仅限旧例外的遗留例外）、`P-256` 根 |
| **TLS 与密钥建立**（PP-26-4956 第 2 步） | **TLS 1.3** 配合 **NIST FIPS 203 `ML-KEM-1024`** 或 **IETF RFC 10024** 后量子/传统混合（`SecP384r1MLKEM1024` / `X25519MLKEM768`） | **ECDH `P-384`** / **DH ≥ 3072 位**（移除较弱曲线与已弃用的 DH 组） | 仅传统的 `X25519`、`P-256 ECDH`、`RSA-2048`、TLS < 1.2 |
| **对称加密与内容哈希**（证据锚点、交付物、成本快照） | **`AES-256`**（FIPS 197）；**`SHA-384` 或 `SHA-512`**（FIPS 180-4，算法敏捷的 `<alg>:<hex>`） | 过渡期间，`sha256` 可用于遗留内容寻址摘要 | `md5`、`sha1`、无前缀的裸哈希 |

---

## 代码库清单与即时迁移状态（PP-26-4956 第 1–6 步）

| 面 | 文件 | 当前算法 | 状态与行动 |
| --- | --- | --- | --- |
| **规范哈希与摘要解析器** | `packages/bim-kernel/src/authorship/canonical.ts` | `contentDigestOf()` 计算 `sha256`、`sha384` 或 `sha512`，新归档固定默认使用 `sha512`。`matchesContentDigest()` 使用固定值中记录的算法。 | **兼容。** `payloadDigest()` 保留历史上的同步 `sha256` 信封格式。`parseDigest()` 仍能读取任意线缆名称，但不声称它们受支持。 |
| **证据锚点、交付物与成本固定** | `packages/bim-kernel/src/graph/document-evidence.ts`、`drawing/deliverable-matrix.ts`、`cost/reconciliation.ts` | 共享的 `CONTENT_DIGEST_RE` 接受 SHA-256/384/512 固定。`resolvePinnedDocumentEvidence()` 针对宿主授权来源字节计算记录的摘要并检查定位器。 | **文档证据字节验证是算法敏捷的。** 历史调用方可继续使用同步的 SHA-256 打开器。SHA-384/512 验证需要 Web Crypto，且没有 SHA-256 回退。其他接受此语法的固定本身并不验证其字节。 |
| **签名信封线缆格式** | `packages/bim-kernel/src/authorship/envelope.ts` | 开放 `alg` 标记，至多 65,536 个 base64url 签名字符，以及精确的 `sha256`/`sha384`/`sha512` 摘要格式 | **线缆格式接受更强的摘要。** 这并不启用签名者，也不授予接受。身份注册表在哈希与提供商验证迁移之前，仍将更强的负载摘要报告为不可验证。现有的 SHA-256 信封仍可读可写。 |
| **宿主密钥日志检查点** | `packages/bim-kernel/src/authorship/checkpoint.ts` | `CHECKPOINT_ALG = "ed25519"` *（未在 CNSA 1.0 或 2.0 中获批）* | **高优先级迁移：** 增加原生 **FIPS 204 `ml-dsa-87`**（在 Node 26 / OpenSSL 3.5+ 中原生支持）检查点签名与验证，并弃用独立 `ed25519`。 |
| **浏览器通行密钥（passkey）签署** | `packages/bim-kernel/src/authorship/webauthn.ts`、`packages/bim-editor/src/contracts/bim/signing/client.ts` | `webauthn-es256`（`COSE -7`，`P-256`——*未在 CNSA 1.0 或 2.0 中获批*） | **高优先级迁移：** 在认证器硬件支持时优先使用 **`ES384` (`COSE -35`，`P-384`)**，立即将通行密钥断言与强制的**服务器端 `ML-DSA-87` 交叉签名 / 带时间戳的后量子信封**配对，并在操作系统/浏览器支持推出时采用后量子 WebAuthn 算法。 |
| **插件包验证** | `docs/ADD-ON-CONTRACT.md`、`packages/bim-kernel/src/packs/` | `sha256` 内容摘要 + 信封签名 | **迁移验证器**，对新签名的包要求 `ML-DSA-87`（或 NIST SP 800-208 `LMS`/`XMSS`）+ `sha384`/`sha512`。 |
| **TLS、CA 与基础设施** | 托管部署（`app.mutinybim.com`、同步服务器、CI/CDN 提供商） | 提供商管理的 TLS/PKI | **PP-26-4956 第 2–5 步：** 强制 **TLS 1.3** 配合后量子 / RFC 10024 混合密钥交换，与基础设施提供商验证 **`RSA 3K`（≥ 3072 位）或 `P-384`** CA 根，禁用非后量子的弱曲线默认值，并监控残留的弱加密（第 6 步）。 |

---

## 贡献者与编码代理的规则

1. **绝不在 `packages/`、`services/` 或 `apps/` 中的任何地方添加新的独立 `Ed25519`、`P-256` (`ES256`)、`X25519`、`DSA` 或 `RSA-2048` 原语**——它们在 CNSA 2.0 或 CNSA 1.0 下均未获批。
2. **所有新的签名、密钥交换和归档完整性代码默认使用 CNSA 2.0**（`ML-DSA-87`、`ML-KEM-1024`、`SHA-384`/`SHA-512`、`AES-256`）；仅当作为 PKI/CA 根或尚未暴露后量子的浏览器/硬件端点的**有文档记录的 CNSA 1.0 过渡期备选**时，才使用 **`P-384` / `RSA-3072+`**。
3. **始终保持摘要与签名算法的敏捷性：** 用 `CONTENT_DIGEST_RE` / `parseDigest()` 而非硬编码单一哈希算法来验证 `<alg>:<hex>` 摘要，并将所有签名路由通过 `SignatureEnvelope`，使后量子算法（`ml-dsa-87`、`ml-dsa-65`、`slh-dsa-*`）无需模式变更即可工作。
4. **将 `checkpoint.ts`（`ed25519`）和 `webauthn.ts`（`ES256`）视为正在进行中的后量子整改项**，而不是可以照搬用于新功能的可接受模板。
