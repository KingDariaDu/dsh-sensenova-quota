# SenseNova 控制台余量（@local/sensenova-quota）

在商汤日日新（SenseNova）控制台登录后，于会话输入框旁实时显示 Token Plan 余量（5 小时窗口与 7 天窗口），并在「插件」页提供登录表单与每个额度池的明细卡片。

## 功能

- **会话输入框右侧的余量药丸**：显示当前模型所在额度池的 5 小时 / 7 天窗口已用百分比；悬停或点击可查看额度、已用、剩余、重置时间与返赠余额。
- **插件页卡片**：首次使用需要登录；登录后展示每个额度池的 5 小时与 7 天窗口、返赠余额与到期时间，并提供刷新与清除账号。
- **自动续期**：Host 侧使用商汤控制台自身的 OIDC 授权码 + PKCE 流程登录，将 access_token / refresh_token 存入 DSH 凭据服务；令牌过期前自动用 refresh_token 续期，无需再次输入密码。
- **密码不落盘**：密码仅在登录时用于 JWE 密封提交，随后即被丢弃，只保留控制台令牌。
- **环境密码自动重登**：若 refresh_token 被吊销且环境变量 `SENSENOVA_PASSWORD` 已设置，插件会用已存用户名 + 环境密码**自动重新登录**，不会打断使用；只有环境里没有该变量时，才提示你重新输入。该变量是显式 opt-in——在 Windows 上 `setx SENSENOVA_PASSWORD <密码>` 写入用户环境，**设置后需完全退出并重启 DSH**（含托盘）才会被 Host 进程读到。

## 使用

1. 打开「插件」页，找到 **SenseNova 控制台余量** 卡片。
2. 输入控制台账号密码，点击「登录」。成功后卡片显示额度池明细。
3. 回到任意会话，输入框右侧即出现「商汤 · 5h 45% · 7d 30%」样式的余量药丸。

## 配置

插件行配置（`cordis.patch.yml` 中已提供默认值）：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `consoleBase` | `https://platform.sensenova.cn` | 控制台 origin（企业镜像/预发布可覆盖）。 |
| `pollSeconds` | `60` | 面板向 Host 拉取快照的间隔（秒），也是控制台请求的缓存时长。 |
| `consoleTimeoutMs` | `15000` | 单次控制台请求超时（毫秒）。 |
| `tokenSkewSeconds` | `120` | 距令牌过期多少秒前提前续期。 |
| `allowedHosts` | `[]` | 额外允许的 Host 名（默认已含 localhost / 127.0.0.1 / ::1）。 |

## 安全说明

- 登录请求从 `platform.sensenova.cn` 发起（CSRF cookie 域名绑定），全程由 Host 在 `webServer` 内处理。
- 密码使用 RSA-OAEP + AES-256-GCM 密封成紧凑 JWE（JWKS 密钥 `public:hydra.openid.id-token`），仅用于一次性 IAM 登录请求。
- 路由受信任围栏保护：`Host` 头必须在允许名单内，且任何 `Origin` 必须与 `Host` 一致（防止 DNS rebinding 与跨站伪造）。
- 凭据只存于 DSH 凭据服务。record key 为 `dsh-connect-sensenova-token-plan/sensenova-console`（与参考插件 `dsh-connect-sensenova-token-plan` 共享同一个控制台 grant 与续期链；两个插件都使用 CAS 保护的 `modifyRecord`，并发轮换安全）。若卸载参考插件，请把 `RECORD_KEY` 改回 `sensenova-quota/grant`。

## 限制与已知事项

- 登录流程会经过多个跳转（`platform.sensenova.cn` → `iam.sensecoreapi.cn` → `signin.sensecore.cn`），需要能访问上述域名；若控制台改版，流程可能失效。
- 免费额度的 `grant_balance` 为平台返赠，非「已用」列；插件按平台返回的原样展示。
- 若 refresh_token 失效且环境变量 `SENSENOVA_PASSWORD` 已设置，插件会自动重登；未设置时提示重新登录。

## 致谢

流程与协议细节参考自社区项目：

- [eghrhegpe/dsh-connect-sensenova-token-plan](https://github.com/eghrhegpe/dsh-connect-sensenova-token-plan)（MIT）
- [shaobingtongzhi/sensenova-usage-dashboard](https://github.com/shaobingtongzhi/sensenova-usage-dashboard)
