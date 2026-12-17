# 关联宿主（linked hosts）

**关联宿主**是一种服务：它自己保存 MutinyBIM 模型（例如某家公司的项目模型），让以它的身份登录的人能够从托管版 MutinyBIM 应用中打开这些模型，并让他们的助手在这些模型上工作，同时宿主在每次调用时都自行决定每个人可以做什么。

托管应用（`apps/mutinybim-web`）是客户端。本页面则是宿主需要实现的内容。应用侧的配置见该应用的 README（"Linked hosts"）。

## 宿主提供什么

所有地址均为 https（本机开发环境除外）。

### 1. 一个登录提供方

宿主已经是该应用的登录提供方之一：OAuth 2.1 并配合 PKCE，metadata 位于 `/.well-known/oauth-authorization-server`（或 OpenID discovery），动态客户端注册或预注册的公开客户端 id，以及一个其 `sub` 字段命名该用户的 UserInfo 端点。

### 2. 一张窄权限通行证（`models.scope`）

用户登录之后，应用可能再请求一次授权，`scope` 仅设为宿主的模型权限，并带上它自己的回调地址：

```
<origin>/auth/<provider id>/models/callback
```

宿主：

- 展示它自己的同意界面（"打开你在这里有权访问的建筑项目模型；除此之外无权访问"），并拒绝它未批准的应用所请求的该权限；
- 在 `models.token`（默认为其令牌端点）签发一个访问句柄（约一小时）和一个每次使用都会轮换的刷新句柄；第二次使用旧的刷新句柄即终止该通行证；
- 仅在 `models.list`、`models.mcp` 和 `models.revoke` 处接受这些句柄，绝不作为通用登录。

令牌响应是普通的 OAuth JSON：`access_token`、`refresh_token`、`expires_in`、`token_type: "Bearer"`、`scope`。错误也是 OAuth 错误；刷新时返回 `400 invalid_grant` 意味着用户必须重新连接。

### 3. 清单（`models.list`）

`GET`，携带 `Authorization: Bearer <访问句柄>`：

```json
{
  "subject": "<UserInfo 所命名的该用户同一 id>",
  "models": [
    {
      "id": "<宿主工具服务器所接受的模型 id>",
      "project_id": "<宿主工具服务器所接受的项目 id>",
      "label": "9901 Sample Warehouse",
      "group": "Example projects",
      "can_edit": true,
      "open_url": "https://host.example/models/<project>"
    }
  ],
  "next_offset": null
}
```

- 只包含该用户有权打开的模型，以宿主当下的判断为准。`can_edit` 是宿主对修改权限的回答。
- 启动模型关联的已登录应用账户必须完成这次关联。如果中途换了账户，请从正确的账户重新发起模型关联。
- `subject`（若出现）必须与用户的关联登录一致。应用会检查它，确保新建的或刷新后的通行证可用。被拒绝的新连接不会取代先前的通行证。
- `open_url` 在宿主侧打开模型（应用在新标签页中打开它）。来自与 `models.list` 不同源的地址不会显示。
- 每页最多 500 行；`next_offset`（或 `null`）用于下一页。
- `401`：通行证已结束；应用请用户重新连接。其他任何失败：应用提示宿主无法访问，并保留用户自己的模型不受影响。

### 4. 工具服务器（`models.mcp`）

MCP Streamable HTTP，提供开放的核心工具以及与开放工具服务器（`@permitzip/bim-mcp`，`PROJECT_SCHEMAS`）相同的参数：应用发送来自清单的 `model_id` 和 `project_id`，以及来自通行证的 bearer。它还发送：

| Header | 含义 |
| --- | --- |
| `x-linked-agent-name` | 正在代表用户行动的助手，按其自称的名称（用于模型的操作历史与"谁在这里"列表）。 |
| `x-linked-run-id` | 助手的会话，以稳定 id 表示。 |

宿主：

- 在每次调用时检查用户权限（`forbidden` 拒绝意味着权限已失去，应用会说明这一点）；
- 在自己的密封机器上运行脚本，并可以设置上限（拒绝时会指出是哪个上限）；
- 将 `bim_apply_output` 和 `bim_save_part_type` 视为已被用户批准：应用会在发送前先询问用户（在助手自己的批准框中，或在应用的批准页面上）。宿主仍然会拒绝用户角色不允许的操作。

应用对关联模型只发送核心工具。其他工具族在关联模型上会被拒绝，并附文字说明，指向 `open_url`。

### 5. 吊销（`models.revoke`，可选）

RFC 7009：`POST` `token=<句柄>`。当用户关闭关联项目时，应用交回两个句柄。宿主也应允许用户从其自身设置中终止该通行证。

## 应用保留什么

- 该通行证，以部署环境 `MUTINYBIM_WEB_LINK_KEY` 下的 AES-256-GCM 密文（无密钥则此功能关闭）。
- 该清单，以本地 id（`lk-…`）保存，最多每分钟从宿主刷新一次，每次读取后替换。
- 除此之外不保留宿主的一切：不保留模型内容，不保留文件。

## 测试一个宿主

`apps/mutinybim-web/__tests__/linked-hosts.test.ts` 让应用对着本机上的一个模拟宿主运行，并作为应用发送与期望内容的参考。
