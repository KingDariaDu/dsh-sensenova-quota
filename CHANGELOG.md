# Changelog

All notable changes to this plugin are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Fixed

- **DSH 0.4.0 compatibility**: changed `engines.dsh` to `^0.4.0-alpha.1` (accepts 0.4.0-alpha.1, 0.4.0 and later 0.4.x, rejects 0.5.0) and widened the `@deepseek-ai/dsh-*` peer upper bounds to `<0.5.0-0`. Verified the slot names (`conversation.input.right`, `plugins.bundle.config`, `sidebar.panellist`), the client `__ModuleLoader__` protocol, the credentials service methods and the webServer route API still exist in 0.4.0-alpha.1; no code changes were needed. Bumped the version to 1.0.2.
- **DSH 0.3.0-rc.1 compatibility**: declared `engines.dsh` (`>=0.3.0-0 <0.4.0-0`) so the compatibility check keys on the DSH runtime version instead of the peer ranges, and widened the `@deepseek-ai/dsh-*` peer upper bounds from `<0.3` to `<0.4.0-0`. Without this the bundle was refused with `incompatible-version` after the DSH upgrade. (The peer widen is a safety net only — `engines.dsh` alone now decides.)

### Changed

- Renamed the package from `@local/sensenova-quota` to **`dsh-sensenova-quota`** (unscoped, matching the community naming convention of `dsh-connect-sensenova-token-plan`), so the bundle can be published to npm and installed straight from git. Internal identifiers (`package.json` `name`, `index.js` `NAME`, `client.js` loader `id`/`NS`, `cordis.patch.yml` `name`) were renamed together; the HTTP routes `/api/sensenova-quota/*` are unchanged.
- Repository URL corrected to `github.com/KingDariaDu/dsh-sensenova-quota`.
- Dropped `"private": true` from `package.json` so the package is publishable.

## [1.0.0] - 2026-11-14

### Added

- Host half (`index.js`): SenseNova console sign-in via the console's own OIDC authorization-code + PKCE flow; password sealed into a compact JWE (RSA-OAEP + AES-256-GCM) and submitted once, then discarded. Grant (access + refresh token) stored in the DSH credentials service under `sensenova-quota/grant`; automatic refresh before expiry.
- Host routes: `GET /api/sensenova-quota/snapshot` and `POST /api/sensenova-quota/account` (login / forget), guarded by a trust fence (Host allowlist + Origin/Host match).
- Client half (`client.js`): quota pill in `conversation.input.right` (current model's pool, 5h / 7d usage), left-sidebar entry in `sidebar.panellist` + `main`, and a config card in `plugins.bundle.config`. Inline styling on real `--dsw-alias-*` theme tokens (light/dark adaptive) plus a `<style>` element for hover/focus polish.
- Locale: `locale/zh.json` + `locale/en.json`, bilingual UI.

### Security

- Password never persisted; tokens only in the DSH credentials service.
- Trust fence on all Host routes prevents DNS-rebinding / cross-origin forgery.
