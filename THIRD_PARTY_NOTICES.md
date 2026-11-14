# Third-party notices

This plugin's wire protocol (OIDC authorization-code + PKCE login flow, compact JWE password sealing, and the SenseNova console quota API shapes) was ported from, and verified against, the following community projects. No code from them is copied verbatim; this bundle keeps only the display half.

## eghrhegpe/dsh-connect-sensenova-token-plan

- Source: <https://github.com/eghrhegpe/dsh-connect-sensenova-token-plan>
- npm: `dsh-connect-sensenova-token-plan`
- License: MIT

The auth flow (IAM login path, JWE segments, PKCE verifier size, OIDC endpoints), the quota API response shape, and the DSH client slot registration patterns (`conversation.input.right` pill, `plugins.bundle.config` card) were studied from this reference. No code was copied verbatim.

## shaobingtongzhi/sensenova-usage-dashboard

- Source: <https://github.com/shaobingtongzhi/sensenova-usage-dashboard>
- License: see repository

Upstream Python tool for the SenseNova console quota; the `pool-usage` endpoint and its response fields were confirmed against this project.

## DeepSeek Harness (DSH)

- Source: <https://github.com/deepseek-ai/deepseek-harness>
- License: MIT

The plugin integrates against DSH's Cordis plugin system (`ctx.webServer`, `ctx.credentials`, client slots `conversation.input.right`, `sidebar.panellist`, `main`, `plugins.bundle.config`) and uses DSH's own theme tokens (`--dsw-alias-*`). No DSH source is redistributed.
