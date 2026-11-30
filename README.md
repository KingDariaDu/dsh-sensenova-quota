# dsh-sensenova-quota

![preview](assets/preview.png)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
[![Node](https://img.shields.io/badge/node-%5E22.19%20%7C%7C%20%3E%3D24-22b573?style=flat-square)](package.json)
[![DSH plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-1c64f2?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)

> **中文** ｜ [English](#english)

登录商汤日日新（SenseNova）控制台后，在 DSH 会话输入框旁**实时显示 Token Plan 余量**（5 小时 / 7 天窗口），并在左侧栏与插件页提供完整额度面板。令牌自动续期，密码不落盘。

[功能](#功能) · [安装](#安装) · [工作原理](#它是怎么工作的) · [颜色语义](#颜色语义) · [配置](#配置) · [安全](#安全) · [许可](#许可)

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

- `GET /api/sensenova-quota/snapshot` — 只读快照：账号状态 + 各额度池的 5h/7d 窗口。
- `POST /api/sensenova-quota/account` — `login` / `forget`。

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
- 若 refresh_token 失效且环境变量 `SENSENOVA_PASSWORD` 已设置，插件会自动重登；未设置时提示重新登录。

## 许可

MIT License。协议与数据形状参考自上述社区项目（各自 MIT / 见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）。

---

<a id="english"></a>

# dsh-sensenova-quota

> [中文](#dsh-sensenova-quota) ｜ **English**

After signing in to the SenseNova console, this plugin shows your **Token Plan quota live next to the composer** (5-hour and 7-day windows), with a full quota panel in the sidebar and on the Plugins page. Tokens renew themselves; the password is never written to disk.

**In one line**: it moves the SenseNova console's own quota view into DeepSeek Harness, so you can watch how much of your 5-hour and weekly credit windows remain without leaving the editor.

## Features

- **Quota pill by the composer** (`conversation.input.right`): shows the 5-hour / weekly usage of the pool your current model belongs to, with a status dot colored by the tightest window; hover or click to expand a card with limit, used, remaining, reset time and grant balance.
- **Sidebar entry** (`sidebar.panellist` + `main`): one click on the chart icon in the left rail opens the full panel — no need to drill into the Plugins detail page.
- **Plugins-page card** (`plugins.bundle.config`): sign-in form + per-pool detail cards + refresh + forget account.
- **Automatic renewal**: the Host signs in through the console's own OIDC authorization-code + PKCE flow and stores the access/refresh tokens in the DSH credentials service; the token is renewed with the refresh token shortly before expiry, so you never re-enter the password.
- **Password-less auto recovery**: if the refresh token is revoked and the `SENSENOVA_PASSWORD` environment variable is set, the plugin **logs in again on its own** with the stored username + environment password instead of interrupting your work; without it, you are asked to sign in.
- **Password never persisted**: the password is used only to seal a one-shot JWE login submission, then discarded — only console tokens are kept.
- **Bilingual**: follows the DSH interface language (zh / en).

## Install

### Option 1 — straight from git (recommended)

In the DSH sidebar, **Plugins → Add plugin**, and paste the repository URL:

```
https://github.com/KingDariaDu/dsh-sensenova-quota
```

Or from the command line:

```powershell
dsh plugin --profile desktop add https://github.com/KingDariaDu/dsh-sensenova-quota
```

Then **fully quit and restart DSH** (including the tray).

### Option 2 — from a local directory

```powershell
git clone https://github.com/KingDariaDu/dsh-sensenova-quota.git
# point Plugins -> Add plugin at that directory, or:
dsh plugin --profile desktop add <path-to-directory>
```

> If you also have the reference plugin [`dsh-connect-sensenova-token-plan`](https://github.com/eghrhegpe/dsh-connect-sensenova-token-plan) installed, this bundle **shares its console login** (the same grant and renewal chain). No duplicate sign-in, no conflicts.

First use: open the **Plugins** page (or click the chart icon in the left rail), enter your console credentials under "Connect SenseNova console", and sign in. The quota pill then appears at the right of every composer.

### Optional: password-less auto recovery

```powershell
# Windows
setx SENSENOVA_PASSWORD <your-console-password>
# macOS / Linux
export SENSENOVA_PASSWORD="<your-console-password>"
```

**Fully quit and restart DSH afterwards** (`setx` only affects new processes). Even if the refresh token dies, the plugin logs back in on its own and nothing interrupts your work. **The password is never written to disk or logs** — it is used only for the one-shot login request and then discarded.

## How it works

The Host obtains and renews tokens in the background using the console's own standard sign-in; while a panel is open it polls a read-only local route (every 60 s by default) and stops as soon as the panel closes.

- `GET /api/sensenova-quota/snapshot` — read-only snapshot: account state + each pool's 5h/7d windows.
- `POST /api/sensenova-quota/account` — `login` / `forget`.

The protocol details (OIDC/PKCE, JWE password sealing, redirect walk) were ported from the community projects:

- [eghrhegpe/dsh-connect-sensenova-token-plan](https://github.com/eghrhegpe/dsh-connect-sensenova-token-plan) (MIT)
- [shaobingtongzhi/sensenova-usage-dashboard](https://github.com/shaobingtongzhi/sensenova-usage-dashboard)

## Color semantics

The progress bars and percentage text are **not decoration** — they are a semantic hint about how much is left, using DSH's own state color tokens (`--dsw-alias-state-*`), so they adapt to light/dark automatically:

| State | Threshold (used) | Color | Meaning |
| --- | --- | --- | --- |
| `ok` | `< 80%` | green (`state-success-primary`) | ≥ 20% left, comfortable |
| `low` | `80% ~ 99%` | amber (`state-warn-primary`) | ≤ 20% left, start planning |
| `exhausted` | `≥ 100%` | red (`state-error-primary`) | spent — switch models or wait for reset |

- **Tightest window wins**: the pill's status dot takes the worse of the 5-hour and weekly windows (`worseTier`), so a full 5-hour window is not reported as "comfortable" just because the week still has room.
- **Perceivable thresholds**: 80% is the "plan now that 20% remains" line, 100% is hard exhaustion; both live in `tierOf` in `client.js` and are yours to tune.
- **Same color, same meaning**: green = fine, amber = warning, red = error — consistent with DSH's built-in components, so there is nothing new to learn.

## Configuration

Row config (defaults in `cordis.patch.yml`, overridable under Settings → Plugins → Plugin config):

| Key | Default | Description |
| --- | --- | --- |
| `consoleBase` | `https://platform.sensenova.cn` | Console origin (override for an enterprise mirror / staging tenant). |
| `pollSeconds` | `60` | How often the panel asks the Host again, in seconds — also the console request cache duration. |
| `consoleTimeoutMs` | `15000` | Deadline for one console call, in milliseconds. |
| `tokenSkewSeconds` | `120` | How many seconds before expiry to renew the token. |
| `allowedHosts` | `[]` | Extra host names this Host answers as (loopback defaults are already included). |

## Security

- Login requests originate from `platform.sensenova.cn` (CSRF cookie domain binding) and are handled entirely by the Host inside `webServer`.
- The password is sealed with RSA-OAEP + AES-256-GCM into a compact JWE (JWKS key `public:hydra.openid.id-token`) for a single IAM login call.
- Routes are guarded by a trust fence: the `Host` header must be on the allowlist, and any `Origin` must match it (prevents DNS rebinding and cross-site forgery).
- Credentials live only in the DSH credentials service, record key `dsh-connect-sensenova-token-plan/sensenova-console` (shared login chain with the reference plugin; concurrent rotation is CAS-guarded via `modifyRecord`). No plaintext credential files, no debug logging.

## Boundaries & known issues

- The panel shows the **console's own numbers**, identical to the web console. It does not operate on your account (no plan changes, no spending credits, never touches key material).
- The login flow walks several redirects (`platform.sensenova.cn` → `iam.sensecoreapi.cn` → `signin.sensecore.cn`) and needs those domains reachable; if the console changes, the flow may break.
- The free tier's `grant_balance` is a platform grant, not a "used" figure; it is displayed exactly as the platform returns it.
- If the refresh token is revoked and `SENSENOVA_PASSWORD` is set, the plugin re-logs in automatically; otherwise it asks you to sign in again rather than showing stale data.

## License

MIT. The protocol and data shapes were referenced from the community projects above (each MIT — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
