# Changelog

All notable changes to this plugin are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/).

## [1.0.0] - 2026-11-14

### Added

- Host half (`index.js`): SenseNova console sign-in via the console's own OIDC authorization-code + PKCE flow; password sealed into a compact JWE (RSA-OAEP + AES-256-GCM) and submitted once, then discarded. Grant (access + refresh token) stored in the DSH credentials service under `sensenova-quota/grant`; automatic refresh before expiry.
- Host routes: `GET /api/sensenova-quota/snapshot` and `POST /api/sensenova-quota/account` (login / forget), guarded by a trust fence (Host allowlist + Origin/Host match).
- Client half (`client.js`): quota pill in `conversation.input.right` (current model's pool, 5h / 7d usage), left-sidebar entry in `sidebar.panellist` + `main`, and a config card in `plugins.bundle.config`. Inline styling on real `--dsw-alias-*` theme tokens (light/dark adaptive) plus a `<style>` element for hover/focus polish.
- Locale: `locale/zh.json` + `locale/en.json`, bilingual UI.

### Security

- Password never persisted; tokens only in the DSH credentials service.
- Trust fence on all Host routes prevents DNS-rebinding / cross-origin forgery.
