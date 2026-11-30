# dsh-sensenova-quota

> 登录商汤日日新（SenseNova）控制台后，在 DSH 会话输入框旁实时显示 Token Plan 余量（5 小时 / 7 天窗口），并在左侧栏与插件页提供完整额度面板。令牌自动续期，密码不落盘。

[安装](#安装) · [工作原理](#它是怎么工作的) · [颜色语义](#颜色语义) · [配置](#配置) · [安全](#安全) · [许可](#许可)

[![MIT license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

**一句话**：把商汤控制台自己的额度口径搬进 DeepSeek Harness，写代码时不用切网页就能盯住 5 小时与每周的积分窗口还剩多少。

## 功能

- **输入框余量药丸**（`conversation.input.right`）：显示当前模型所在额度池的 5 小时 / 每周已用百分比，状态点按最紧的窗口着色；悬停或点击展开额度卡，可看额度、已用、剩余、重置时间与返赠余额。
- **左侧栏入口**（`sidebar.panellist` + `main`）：左栏图表图标点击即开完整面板，无需进「插件」详情页。
- **插件页卡片**（`plugins.bundle.config`）：登录表单 + 每个额度池的明细卡片 + 刷新 + 清除账号。
- **自动续期**：Host 侧用商汤控制台自身的 OIDC 授权码 + PKCE 流程登录，将 access_token / refresh_token 存入 DSH 凭据服务；令牌过期前自动用 refresh_token 续期，无需再次输入密码。
- **环境密码自动重登**：若 refresh_token 被吊销且已设置环境变量 `SENSENOVA_PASSWORD`，插件会用已存用户名 + 环境密码**自动重新登录**，不打断使用；未设置时提示重新登录。
- **密码不落盘**：密码仅在登录时用于 JWE 密封提交，随后即被丢弃，只保留控制台令牌。
- **中英双语**：随 DSH 界面语言自动切换。

## 安装

### 方式一：从 git 仓库直接安装（推荐）

在 DSH 侧边栏 **Plugins → Add plugin**，输入仓库地址即可：

```
https://github.com/KingDariaDu/dsh-sensenova-quota
```

或在命令行：

```powershell
dsh plugin --profile desktop add https://github.com/KingDariaDu/dsh-sensenova-quota
```

安装后**完全退出并重启 DSH**（含托盘）。

### 方式二：从本地目录安装

```powershell
git clone https://github.com/KingDariaDu/dsh-sensenova-quota.git
# 在 DSH 中通过 Plugins → Add plugin 指向该目录，或
dsh plugin --profile desktop add <本地目录路径>
```

> 若你同时安装参考插件 [`dsh-connect-sensenova-token-plan`](https://github.com/eghrhegpe/dsh-connect-sensenova-token-plan)，本插件与其**共用同一条控制台登录**（同一个 grant 与续期链），不会重复登录，也互不冲突。

首次使用：打开 **Plugins** 页（或点左侧栏图表图标），在「连接商汤控制台」输入控制台账号密码，点击登录。成功后即可在任意会话输入框右侧看到余量药丸。

### 可选：免密自动重登

```powershell
# Windows
setx SENSENOVA_PASSWORD <你的控制台密码>
# macOS / Linux
export SENSENOVA_PASSWORD="<你的控制台密码>"
```

设置后**完全退出并重启 DSH**（`setx` 只影响新进程）。之后即使 refresh_token 失效，插件也会自动重新登录，不会打断使用。**密码永远不会被写入磁盘或日志**——仅用于一次性登录请求，之后即丢弃。

## 它是怎么工作的

Host 在后台用商汤标准登录拿令牌并自动续期；面板打开时轮询一个只读本地路由（默认每 60 秒），关掉即停。

协议细节（OIDC/PKCE、密码 JWE 封包、跳转链）参考自社区项目：

- [eghrhegpe/dsh-connect-sensenova-token-plan](https://github.com/eghrhegpe/dsh-connect-sensenova-token-plan)（MIT）
- [shaobingtongzhi/sensenova-usage-dashboard](https://github.com/shaobingtongzhi/sensenova-usage-dashboard)

## 颜色语义

进度条与百分比文本的颜色**不是装饰**，而是对「剩余余量」的语义暗示，使用 DSH 宿主自身的状态色令牌（`--dsw-alias-state-*`），随明暗主题自动适配：

| 状态 | 阈值（已用占比） | 颜色 | 含义 |
| --- | --- | --- | --- |
| `ok` | `< 80%` | 绿（`state-success-primary`） | 剩余 ≥ 20%，充裕 |
| `low` | `80% ~ 99%` | 琥珀（`state-warn-primary`） | 剩余 ≤ 20%，开始吃紧 |
| `exhausted` | `≥ 100%` | 红（`state-error-primary`） | 已耗尽，需要切换模型或等待重置 |

- **取最紧的窗口**：药丸状态点取 5 小时与每周两个窗口中的较差者（`worseTier`），避免 5 小时已满但每周还多时误报成「充裕」。
- **阈值可感知**：80% 是「还剩 20% 就该开始规划」的经验线，100% 是硬耗尽；两档都在 `client.js` 的 `tierOf` 中，可自行调整。
- **同色同义**：绿 = 正常、琥珀 = 警告、红 = 错误，与 DSH 内建组件的语义一致，用户无需重新学习。

## 配置

插件行配置（`cordis.patch.yml` 默认值，可在 设置 → 插件 → 插件配置 覆盖）：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `consoleBase` | `https://platform.sensenova.cn` | 控制台 origin（企业镜像/预发布可覆盖）。 |
| `pollSeconds` | `60` | 面板向 Host 拉取快照的间隔（秒），也是控制台请求的缓存时长。 |
| `consoleTimeoutMs` | `15000` | 单次控制台请求超时（毫秒）。 |
| `tokenSkewSeconds` | `120` | 距令牌过期多少秒前提前续期。 |
| `allowedHosts` | `[]` | 额外允许的 Host 名（默认已含 localhost / 127.0.0.1 / ::1）。 |

## 安全

- 登录请求从 `platform.sensenova.cn` 发起（CSRF cookie 域名绑定），全程由 Host 在 `webServer` 内处理。
- 密码使用 RSA-OAEP + AES-256-GCM 密封成紧凑 JWE（JWKS 密钥 `public:hydra.openid.id-token`），仅用于一次性 IAM 登录请求。
- 路由受信任围栏保护：`Host` 头必须在允许名单内，且任何 `Origin` 必须与 `Host` 一致（防止 DNS rebinding 与跨站伪造）。
- 凭据只存于 DSH 凭据服务，record key 为 `dsh-connect-sensenova-token-plan/sensenova-console`（与参考插件共用同一条登录链，并发轮换经 CAS 保护的 `modifyRecord`）；不写任何明文凭据文件或调试日志。

## 边界与已知事项

- 面板显示的是**控制台自己的口径**，与网页控制台一致；不代你操作账务（不改套餐、不代扣积分、不碰 Key 明文）。
- 登录流程会经过多个跳转（`platform.sensenova.cn` → `iam.sensecoreapi.cn` → `signin.sensecore.cn`），需要能访问上述域名；若控制台改版，流程可能失效。
- 免费额度的 `grant_balance` 为平台返赠，非「已用」列；插件按平台返回的原样展示。
- 若 refresh_token 失效（返回 401/403），插件会提示重新登录，而不是静默显示旧数据。

## 许可

MIT License。协议与数据形状参考自上述社区项目（各自 MIT / 见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）。
