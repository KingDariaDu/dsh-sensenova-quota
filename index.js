/**
 * @local/sensenova-quota — Host half.
 *
 * Signs in to the SenseNova console through its own OIDC authorization-code
 * flow (PKCE + JWE-sealed password), keeps the grant in the DSH credentials
 * service, renews the access token on its own, and answers the browser half
 * through the Host web server.
 *
 * Endpoints and flow are ported from the community reference implementation
 * (eghrhegpe/dsh-connect-sensenova-token-plan, MIT) and the upstream Python
 * tool (shaobingtongzhi/sensenova-usage-dashboard). The wire shapes were
 * confirmed against that reference; this bundle keeps only the display half.
 */
import { createHash } from 'node:crypto';

const NAME = '@local/sensenova-quota';
// B (user choice): share the login with the reference plugin
// dsh-connect-sensenova-token-plan so both plugins use ONE console grant and
// one refresh lifecycle. That plugin stores its grant under
// 'dsh-connect-sensenova-token-plan/sensenova-console'; the payload shape is
// identical (version 1, accessToken/refreshToken/expiresAt). Both plugins use
// CAS-protected modifyRecord, so concurrent rotation is safe. If the reference
// plugin is removed, point this back to 'sensenova-quota/grant'.
const RECORD_KEY = 'dsh-connect-sensenova-token-plan/sensenova-console';
const USERNAME_REF = 'SENSENOVA_USERNAME';
const PASSWORD_REF = 'SENSENOVA_PASSWORD';

const CONFIG_DEFAULTS = Object.freeze({
  consoleBase: 'https://platform.sensenova.cn',
  iamBase: 'https://iam.sensecoreapi.cn',
  tokenEndpoint: 'https://signin.sensecore.cn/oauth2/token',
  jwksEndpoint: 'https://signin.sensecore.cn/.well-known/jwks.json',
  clientId: 'nova',
  scope: 'openid offline offline_access',
  encKeyId: 'public:hydra.openid.id-token',
  redirectUri: 'https://platform.sensenova.cn',
  pollSeconds: 60,
  consoleTimeoutMs: 15000,
  loginTimeoutMs: 20000,
  tokenSkewSeconds: 120,
  admittedHosts: ['localhost', '127.0.0.1', '[::1]', '::1'],
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36',
});

const USER_AGENT = CONFIG_DEFAULTS.userAgent;

// ─────────────────────────────────────────────────────────────────────────────
// Settings resolution
// ─────────────────────────────────────────────────────────────────────────────

function str(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback;
}

function clampInt(value, fallback, min) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  const v = Math.floor(n);
  if (min !== undefined && v < min) return fallback;
  return v;
}

function stripSlash(value) {
  return String(value).replace(/\/+$/, '');
}

function resolveSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const consoleBase = stripSlash(str(source.consoleBase, CONFIG_DEFAULTS.consoleBase));
  const admitted = new Set(CONFIG_DEFAULTS.admittedHosts);
  if (Array.isArray(source.allowedHosts)) {
    for (const entry of source.allowedHosts) {
      const h = str(entry, '').toLowerCase();
      if (h !== '') admitted.add(h);
    }
  }
  return {
    consoleBase,
    iamBase: stripSlash(str(source.iamBase, CONFIG_DEFAULTS.iamBase)),
    tokenEndpoint: str(source.tokenEndpoint, CONFIG_DEFAULTS.tokenEndpoint),
    jwksEndpoint: str(source.jwksEndpoint, CONFIG_DEFAULTS.jwksEndpoint),
    clientId: str(source.clientId, CONFIG_DEFAULTS.clientId),
    scope: str(source.scope, CONFIG_DEFAULTS.scope),
    encKeyId: str(source.encKeyId, CONFIG_DEFAULTS.encKeyId),
    redirectUri: str(source.redirectUri, CONFIG_DEFAULTS.redirectUri),
    pollSeconds: clampInt(source.pollSeconds, CONFIG_DEFAULTS.pollSeconds, 5),
    consoleTimeoutMs: clampInt(source.consoleTimeoutMs, CONFIG_DEFAULTS.consoleTimeoutMs, 1000),
    loginTimeoutMs: clampInt(source.loginTimeoutMs, CONFIG_DEFAULTS.loginTimeoutMs, 1000),
    tokenSkewSeconds: clampInt(source.tokenSkewSeconds, CONFIG_DEFAULTS.tokenSkewSeconds, 0),
    admittedHosts: admitted,
  };
}

function hostName(host) {
  if (host.startsWith('[') && host.includes(']')) return host.slice(0, host.indexOf(']') + 1);
  const colons = host.split(':');
  if (colons.length > 2) {
    const penultimate = colons[colons.length - 2] ?? '';
    const last = colons[colons.length - 1] ?? '';
    if (/^\d+$/.test(penultimate) && /^\d+$/.test(last)) return host.slice(0, host.lastIndexOf(':'));
    return host;
  }
  return colons.length > 1 ? host.slice(0, host.lastIndexOf(':')) : host;
}

function isAdmitted(request, allowedHosts) {
  const host = str(request.headers?.host, '').toLowerCase();
  if (host === '' || !allowedHosts.has(hostName(host))) return false;
  const origin = request.headers?.origin;
  if (typeof origin !== 'string' || origin === '') return true;
  if (origin === 'null') return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Crypto primitives (WebCrypto) — ported from the reference implementation.
// ─────────────────────────────────────────────────────────────────────────────

function b64url(bytes) {
  if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
    throw new Error('b64url expects Uint8Array or ArrayBuffer');
  }
  return Buffer.from(bytes).toString('base64url');
}

function b64urlDecode(segment) {
  return Buffer.from(segment, 'base64url').toString('utf8');
}

function readJwtClaims(token) {
  const segments = String(token ?? '').split('.');
  if (segments.length < 2) return {};
  try {
    const parsed = JSON.parse(b64urlDecode(segments[1]));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readJwtExpiry(token) {
  const exp = readJwtClaims(token).exp;
  return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : null;
}

const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

async function pkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return { verifier, challenge: b64url(digest) };
}

async function fetchJwks(jwksEndpoint, timeoutMs, cache) {
  const cached = cache.get(jwksEndpoint);
  if (cached !== undefined && Date.now() - cached.at < 600_000) return cached.keys;
  const response = await fetch(jwksEndpoint, {
    redirect: 'manual',
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`JWKS endpoint returned HTTP ${response.status}`);
  const body = await response.json();
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  if (keys.length === 0) throw new Error('JWKS endpoint returned no keys');
  cache.set(jwksEndpoint, { keys, at: Date.now() });
  return keys;
}

async function sealPassword(password, cfg, jwksCache) {
  const keys = await fetchJwks(cfg.jwksEndpoint, cfg.consoleTimeoutMs, jwksCache);
  const entry = keys.find((k) => k?.kid === cfg.encKeyId);
  if (entry === undefined) throw new Error(`JWKS has no key ${cfg.encKeyId}`);
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'RSA', n: entry.n, e: entry.e, alg: 'RSA-OAEP', ext: true },
    { name: 'RSA-OAEP', hash: 'SHA-1' },
    false,
    ['encrypt'],
  );
  const contentKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const rawKey = new Uint8Array(await crypto.subtle.exportKey('raw', contentKey));
  const iv = crypto.getRandomValues(new Uint8Array(GCM_IV_BYTES));
  const protectedHeader = b64url(new TextEncoder().encode(JSON.stringify({ alg: 'RSA-OAEP', enc: 'A256GCM' })));
  const plaintext = new TextEncoder().encode(password);
  const sealedGcm = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(protectedHeader), tagLength: 128 },
      contentKey,
      plaintext,
    ),
  );
  const ciphertext = sealedGcm.subarray(0, sealedGcm.length - GCM_TAG_BYTES);
  const gcmTag = sealedGcm.subarray(sealedGcm.length - GCM_TAG_BYTES);
  const sealed = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, key, rawKey);
  return [protectedHeader, b64url(sealed), b64url(iv), b64url(ciphertext), b64url(gcmTag)].join('.');
}

// ─────────────────────────────────────────────────────────────────────────────
// Auth flow — hand-driven redirect walk with one cookie jar.
// ─────────────────────────────────────────────────────────────────────────────

function paramOf(url, name) {
  try {
    return new URL(url).searchParams.get(name) ?? '';
  } catch {
    return '';
  }
}

function nextFromBody(body, wanted) {
  const text = String(body ?? '');
  if (text === '') return '';
  const absolute = /https?:\/\/[^"'\s<>]+[?&][^"'\s<>]*/g;
  for (const match of text.matchAll(absolute)) {
    if (wanted.test(match[0])) return match[0];
  }
  const meta = /<meta[^>]+http-equiv=["']refresh["'][^>]+url=["']([^"']+)/i.exec(text);
  if (meta !== null) return meta[1] ?? '';
  for (const pattern of [
    /window\.location\.replace\(["']([^"']+)["']/,
    /window\.location\.href\s*=\s*["']([^"']+)["']/,
    /location\.href\s*=\s*["']([^"']+)["']/,
    /window\.location\s*=\s*["']([^"']+)["']/,
  ]) {
    const found = pattern.exec(text);
    if (found !== null) return found[1] ?? '';
  }
  return '';
}

async function httpGet(url, init, timeoutMs) {
  const { timeoutMs: t = timeoutMs, ...rest } = init;
  return fetch(url, {
    ...rest,
    redirect: 'manual',
    headers: { 'user-agent': USER_AGENT, accept: '*/*', ...(rest.headers ?? {}) },
    signal: AbortSignal.timeout(t),
  });
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

function collectCookies(response, jar) {
  const raw = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  for (const line of raw) {
    const [pair = ''] = line.split(';');
    const index = pair.indexOf('=');
    if (index > 0) jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
  }
}

async function followUntil(start, wanted, jar, cfg) {
  let location = start;
  for (let hop = 0; hop < 6 && location !== ''; hop += 1) {
    if (wanted.test(location)) return location;
    const response = await httpGet(location, { headers: { cookie: cookieHeader(jar) } }, cfg.loginTimeoutMs);
    collectCookies(response, jar);
    const next = String(response.headers.get('location') ?? '');
    location = next !== '' ? next : nextFromBody(await response.text(), wanted);
  }
  return wanted.test(location) ? location : '';
}

async function obtainLoginChallenge(cfg, jar, challenge, nonce) {
  const url = new URL('/oauth2/auth', cfg.consoleBase);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', cfg.redirectUri);
  url.searchParams.set('scope', cfg.scope);
  url.searchParams.set('state', nonce);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  const response = await httpGet(url.toString(), { headers: { cookie: cookieHeader(jar) } }, cfg.loginTimeoutMs);
  collectCookies(response, jar);
  const next = String(response.headers.get('location') ?? '');
  const body = next !== '' ? '' : await response.text();
  return next !== '' ? next : nextFromBody(body, /login_challenge/);
}

async function postIamLogin(cfg, jar, loginChallenge, username, password, jwksCache) {
  const sealed = await sealPassword(password, cfg, jwksCache);
  const iamUrl = `${cfg.iamBase}/iam/authn/v1/auth/nova/login`;
  const response = await fetch(iamUrl, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      origin: cfg.consoleBase,
      referer: `${cfg.consoleBase}/`,
      cookie: cookieHeader(jar),
      'user-agent': USER_AGENT,
    },
    body: JSON.stringify({
      username,
      password: sealed,
      challenge: loginChallenge,
      is_encrypt: true,
    }),
    signal: AbortSignal.timeout(cfg.loginTimeoutMs),
  });
  collectCookies(response, jar);
  let body = '';
  try {
    body = await response.text();
  } catch {
    body = '';
  }
  let iamBody = {};
  try {
    iamBody = JSON.parse(body);
  } catch {
    iamBody = {};
  }
  const redirect = String(iamBody?.redirect ?? '');
  if (!response.ok || redirect === '') {
    const detail =
      iamBody?.message ||
      iamBody?.error ||
      iamBody?.details?.[0]?.message ||
      iamBody?.details?.[0]?.reason ||
      `HTTP ${response.status}`;
    throw new Error(`登录失败：${detail}（${body.slice(0, 200)}）`);
  }
  return redirect;
}

async function obtainAuthCode(cfg, jar, redirect, nonce) {
  const codeUrl = await followUntil(redirect, /code=/, jar, cfg);
  const code = paramOf(codeUrl, 'code');
  if (code === '') throw new Error('登录流程未拿到 authorization code');
  const callbackState = paramOf(codeUrl, 'state');
  if (callbackState !== nonce) {
    throw new Error(`回调 state 与发起时的 nonce 不一致（expected ${nonce.slice(0, 8)}…, got ${callbackState.slice(0, 8)}…）`);
  }
  return code;
}

async function exchangeCodeForToken(cfg, code, verifier) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    scope: cfg.scope,
  });
  const response = await fetch(cfg.tokenEndpoint, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT },
    body: body.toString(),
    signal: AbortSignal.timeout(cfg.loginTimeoutMs),
  });
  let tok;
  try {
    tok = await response.json();
  } catch {
    throw new Error(`token 接口返回异常（HTTP ${response.status}）`);
  }
  const accessToken = tok?.access_token;
  if (!accessToken) {
    const msg = tok?.error_description || tok?.error || JSON.stringify(tok);
    throw new Error(`未返回 access_token：${msg}`);
  }
  return {
    accessToken,
    refreshToken: tok?.refresh_token ?? '',
    expiresIn: Number(tok?.expires_in ?? 10800),
  };
}

async function login(username, password, cfg, jwksCache) {
  const jar = new Map();
  const { verifier, challenge } = await pkce();
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const challengeUrl = await obtainLoginChallenge(cfg, jar, challenge, nonce);
  const loginChallenge = paramOf(challengeUrl, 'login_challenge');
  if (loginChallenge === '') throw new Error('无法从授权端点获取 login challenge');
  const redirect = await postIamLogin(cfg, jar, loginChallenge, username, password, jwksCache);
  const code = await obtainAuthCode(cfg, jar, redirect, nonce);
  return exchangeCodeForToken(cfg, code, verifier);
}

async function refresh(refreshToken, cfg) {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    scope: cfg.scope,
  });
  const response = await fetch(cfg.tokenEndpoint, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT },
    body: body.toString(),
    signal: AbortSignal.timeout(cfg.loginTimeoutMs),
  });
  let tok;
  try {
    tok = await response.json();
  } catch {
    throw new Error(`refresh 接口返回异常（HTTP ${response.status}）`);
  }
  const accessToken = tok?.access_token;
  if (!accessToken) {
    const err = tok?.error || '';
    const detail = tok?.error_description || err || JSON.stringify(tok);
    // OAuth2: a dead (rotated/revoked) refresh token is reported as 400
    // invalid_grant, or 401/403 on some endpoints. That token can never be
    // revived — the stored grant must be purged so acquire() does not loop on
    // it. Anything else (network, 5xx) is transient and the grant is kept.
    const rejected = response.status === 400 && err === 'invalid_grant'
      || response.status === 401
      || response.status === 403;
    const error = new Error(rejected
      ? `refresh_token 已被拒绝（HTTP ${response.status}）：${detail}`
      : `refresh 未返回 access_token：${detail}`);
    error.code = rejected ? 'refresh_rejected' : 'refresh_failed';
    throw error;
  }
  return {
    accessToken,
    refreshToken: tok?.refresh_token ?? refreshToken,
    expiresIn: Number(tok?.expires_in ?? 10800),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Grant store (DSH credentials service) + token lifecycle
// ─────────────────────────────────────────────────────────────────────────────

function parseGrant(record) {
  if (record === undefined || record === null || record?.kind !== 'grant') return undefined;
  const payload = record?.payload ?? {};
  if (Number(payload.version) !== 1) return undefined;
  const accessToken = String(payload.accessToken ?? '');
  if (accessToken === '') return undefined;
  return {
    accessToken,
    refreshToken: String(payload.refreshToken ?? ''),
    expiresAt: Number.isFinite(payload.expiresAt) ? payload.expiresAt : readJwtExpiry(accessToken),
  };
}

function grantRecord(grant) {
  return {
    kind: 'grant',
    payload: { version: 1, accessToken: grant.accessToken, refreshToken: grant.refreshToken, expiresAt: grant.expiresAt ?? null },
  };
}

class TokenStore {
  constructor(ctx, cfg) {
    this.ctx = ctx;
    this.cfg = cfg;
    this.cached = undefined;
    this.rejected = new Set();
    this.inflightRefresh = null;
  }

  credentials() {
    return this.ctx.get('credentials') ?? null;
  }

  async readStored() {
    const backend = this.credentials();
    if (backend === null) return undefined;
    try {
      return parseGrant(await backend.readRecord(RECORD_KEY));
    } catch {
      return undefined;
    }
  }

  async store(grant, replacing) {
    const backend = this.credentials();
    if (backend !== null) {
      try {
        await backend.modifyRecord(RECORD_KEY, (current) => {
          if (replacing && parseGrant(current)?.accessToken !== replacing) {
            // Another process rotated the grant; keep theirs.
            return current;
          }
          return Promise.resolve(grantRecord(grant));
        });
      } catch {
        // best-effort
      }
    }
    this.cached = grant;
    this.rejected.delete(grant.accessToken);
  }

  async clear() {
    const backend = this.credentials();
    if (backend !== null) {
      try {
        await backend.deleteRecord(RECORD_KEY).catch(() => {});
        await backend.unset(USERNAME_REF).catch(() => {});
      } catch {}
    }
    this.cached = undefined;
    this.rejected.clear();
  }

  async username() {
    const backend = this.credentials();
    if (backend !== null) {
      try {
        const resolved = await backend.resolve(USERNAME_REF).catch(() => undefined);
        const fromStore = String(resolved?.value ?? '');
        if (fromStore !== '') return fromStore;
      } catch {}
    }
    // Fallback to the environment, matching the reference bundle.
    return String(process.env[USERNAME_REF] ?? '');
  }

  async rememberUsername(username) {
    const backend = this.credentials();
    if (backend !== null) {
      try {
        await backend.set(USERNAME_REF, username);
      } catch {}
    }
  }

  /**
   * The account to auto-login with after a dead refresh token.
   *
   * The password is NEVER persisted. `SENSENOVA_PASSWORD` in the environment
   * is its only durable source, and that is an explicit opt-in: without an
   * env password the panel simply asks again when the refresh token dies.
   * Matches the reference bundle's `readAccount`.
   * @returns {Promise<{username: string, password: string}|undefined>}
   */
  async readAccount() {
    const username = await this.username();
    const password = String(process.env[PASSWORD_REF] ?? '');
    if (username === '' || password.trim() === '') return undefined;
    return { username, password };
  }

  isFresh(grant) {
    if (grant === undefined || grant === null) return false;
    if (this.rejected.has(grant.accessToken)) return false;
    if (grant.expiresAt === null) return true;
    return grant.expiresAt - Date.now() > this.cfg.tokenSkewSeconds * 1000;
  }

  async purgeGrant(accessToken) {
    const backend = this.credentials();
    if (backend !== null) {
      try {
        let onDisk;
        try {
          onDisk = parseGrant(await backend.readRecord(RECORD_KEY));
        } catch {
          onDisk = undefined;
        }
        // If another process already rotated to a different grant, keep theirs.
        if (onDisk !== undefined && accessToken !== undefined && onDisk.accessToken !== accessToken) {
          this.cached = onDisk;
          return;
        }
        await backend.deleteRecord(RECORD_KEY).catch(() => {});
      } catch {
        // best-effort
      }
    }
    this.cached = undefined;
    if (accessToken !== undefined) this.rejected.delete(accessToken);
  }

  async acquire() {
    let grant = this.cached ?? await this.readStored();
    if (this.isFresh(grant)) return grant.accessToken;
    // Needs refresh.
    if (grant && grant.refreshToken !== '') {
      if (this.inflightRefresh === null) {
        this.inflightRefresh = refresh(grant.refreshToken, this.cfg)
          .then((next) => this.store({
            accessToken: next.accessToken,
            refreshToken: next.refreshToken,
            expiresAt: Date.now() + next.expiresIn * 1000,
          }, grant.accessToken))
          .catch(async (error) => {
            this.rejected.add(grant.accessToken);
            if (error?.code === 'refresh_rejected') {
              // The refresh token is dead for good. If an environment password
              // is available, auto-login (opt-in, like the reference bundle);
              // otherwise purge the stored grant so every later acquire() does
              // not loop on it and the panel asks the user to sign in again.
              const account = await this.readAccount();
              if (account !== undefined) {
                try {
                  // loginFromEnv stores + caches the fresh grant itself.
                  return await this.loginFromEnv();
                } catch {
                  // auto-login failed; fall through to purge
                }
              }
              await this.purgeGrant(grant.accessToken).catch(() => {});
            }
            throw error;
          })
          .finally(() => {
            this.inflightRefresh = null;
          });
      }
      grant = await this.inflightRefresh;
      if (this.isFresh(grant)) return grant.accessToken;
    }
    throw new Error('no valid console token; sign in again');
  }

  async state() {
    let grant = this.cached ?? await this.readStored();
    // Proactive renewal: when the stored grant is close to expiry but the
    // access token is still technically valid, kick a refresh now so opening
    // the panel does not catch an already-expired token. Failure is not fatal
    // here — the panel reports the current grant and the poll recovers.
    if (grant !== undefined && !this.isFresh(grant) && grant.refreshToken !== '' && this.inflightRefresh === null) {
      try {
        await this.acquire();
        grant = this.cached ?? await this.readStored();
      } catch {
        // refresh failed (network / rejected); state below reflects the truth
      }
    }
    const username = await this.username();
    return {
      loggedIn: grant !== undefined,
      username,
      expiresAt: grant?.expiresAt ?? null,
      hasRefresh: Boolean(grant?.refreshToken),
      rejected: this.rejected.has(grant?.accessToken ?? ''),
      // Opt-in auto-recovery: whether SENSENOVA_PASSWORD is visible to the Host
      // process. Mirrors the reference bundle's autoRecoverArmed.
      autoRecoverArmed: String(process.env[PASSWORD_REF] ?? '').trim() !== '',
    };
  }

  async loginFromAccount(username, password) {
    const result = await login(username, password, this.cfg, this.jwksCache);
    await this.rememberUsername(username);
    await this.store({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresAt: Date.now() + result.expiresIn * 1000,
    });
    return result;
  }

  /**
   * Auto-recover: after a dead refresh token, log in with the stored username
   * and the ENVIRONMENT password (opt-in via SENSENOVA_PASSWORD). Matches the
   * reference bundle's login-fallback step.
   * @returns {Promise<{accessToken: string, refreshToken: string, expiresIn: number}>}
   */
  async loginFromEnv() {
    const account = await this.readAccount();
    if (account === undefined) throw new Error('no console account is configured');
    const result = await login(account.username, account.password, this.cfg, this.jwksCache);
    await this.rememberUsername(account.username);
    await this.store({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresAt: Date.now() + result.expiresIn * 1000,
    });
    return result;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Quota client — pool-usage with cache + single-flight.
// ─────────────────────────────────────────────────────────────────────────────

function credentialFingerprint(value) {
  return createHash('sha256').update(value).digest('hex').slice(0, 12);
}

class QuotaClient {
  constructor(cfg, store) {
    this.cfg = cfg;
    this.store = store;
    this.cache = new Map();
    this.inflight = new Map();
  }

  async fetchConsole(path) {
    const token = await this.store.acquire();
    const key = `${path}@${credentialFingerprint(token)}`;
    const cached = this.cache.get(key);
    if (cached !== undefined && Date.now() - cached.at < this.cfg.pollSeconds * 1000) return cached.body;
    const inflight = this.inflight.get(key);
    if (inflight) return inflight;
    const run = (async () => {
      let response;
      try {
        response = await fetch(`${this.cfg.consoleBase}${path}`, {
          headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
          signal: AbortSignal.timeout(this.cfg.consoleTimeoutMs),
        });
      } catch (error) {
        throw new Error(`console request failed: ${error?.message ?? error}`);
      }
      if (response.status === 401 || response.status === 403) {
        // Token invalidated: force a fresh token once.
        this.store.rejected.add(token);
        try {
          const fresh = await this.store.acquire();
          const retry = await fetch(`${this.cfg.consoleBase}${path}`, {
            headers: { authorization: `Bearer ${fresh}`, accept: 'application/json' },
            signal: AbortSignal.timeout(this.cfg.consoleTimeoutMs),
          });
          if (!retry.ok) throw new Error(`console returned HTTP ${retry.status} after retry`);
          const retryBody = await retry.json();
          this.cache.set(`${path}@${credentialFingerprint(fresh)}`, { body: retryBody, at: Date.now() });
          return retryBody;
        } catch (error) {
          throw new Error(`console token rejected: ${error?.message ?? error}`);
        }
      }
      if (!response.ok) throw new Error(`console returned HTTP ${response.status}`);
      const body = await response.json();
      this.cache.set(key, { body, at: Date.now() });
      return body;
    })();
    this.inflight.set(key, run);
    try {
      return await run;
    } finally {
      this.inflight.delete(key);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Parsing / normalization
// ─────────────────────────────────────────────────────────────────────────────

function credits(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function epochSeconds(value) {
  if (value === undefined || value === null || value === '' || value === '0') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
}

function normalizeWindow(raw) {
  if (raw === undefined || raw === null) return null;
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    limit: credits(source.limit),
    used: credits(source.used),
    remaining: credits(source.remaining),
    resetAt: epochSeconds(source.reset_at),
  };
}

function parsePools(body) {
  const source = body && typeof body === 'object' ? body : {};
  const plan = source.plan && typeof source.plan === 'object' ? source.plan : {};
  const pools = Array.isArray(source.pools) ? source.pools : [];
  return {
    plan: { id: String(plan.id ?? ''), name: String(plan.name ?? ''), type: String(plan.type ?? '') },
    pools: pools
      .filter((p) => p && typeof p === 'object')
      .map((p) => ({
        id: String(p.id ?? ''),
        name: String(p.name ?? ''),
        poolType: String(p.pool_type ?? p.poolType ?? ''),
        modelIds: Array.isArray(p.model_ids ?? p.modelIds) ? (p.model_ids ?? p.modelIds).map(String) : [],
        window5h: normalizeWindow(p.window_5h ?? p.window5h),
        window7d: normalizeWindow(p.window_7d ?? p.window7d),
        grantBalance: credits(p.grant_balance ?? p.grantBalance),
        nearestGrantExpiry: epochSeconds(p.nearest_grant_expiry ?? p.nearestGrantExpiry),
        nearestGrantExpiringBalance: credits(p.nearest_grant_expiring_balance ?? p.nearestGrantExpiringBalance),
      })),
  };
}

async function buildSnapshot(store, quota) {
  const auth = await store.state();
  if (!auth.loggedIn) {
    return {
      ok: true,
      auth,
      loggedIn: false,
      pollSeconds: store.cfg.pollSeconds,
    };
  }
  try {
    const body = await quota.fetchConsole('/lite/console/v1/tokenplan/pool-usage');
    const pools = parsePools(body);
    return {
      ok: true,
      auth,
      loggedIn: true,
      pollSeconds: store.cfg.pollSeconds,
      pools,
    };
  } catch (error) {
    const message = error?.message ?? String(error);
    const refreshDead = error?.code === 'refresh_rejected';
    return {
      ok: false,
      error: message,
      code: refreshDead
        ? 'refresh_rejected'
        : /sign in again|no valid console token/.test(message)
          ? 'jwt_expired'
          : 'console_error',
      auth,
      pollSeconds: store.cfg.pollSeconds,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// HTTP route primitives
// ─────────────────────────────────────────────────────────────────────────────

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'referrer-policy': 'no-referrer',
};

function writeJson(res, status, body, headers = {}) {
  res.writeHead(status, { ...JSON_HEADERS, ...headers });
  res.end(JSON.stringify(body));
}

async function readJsonBody(request, limit = 8192) {
  const chunks = [];
  let received = 0;
  try {
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      received += buffer.byteLength;
      if (received > limit) return { ok: false, error: 'request body is too large' };
      chunks.push(buffer);
    }
  } catch {
    return { ok: false, error: 'could not read the request body' };
  }
  if (chunks.length === 0) return { ok: false, error: 'a JSON body is required' };
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'the body must be a JSON object' };
    }
    return { ok: true, value: parsed };
  } catch {
    return { ok: false, error: 'the body is not valid JSON' };
  }
}

function withOrigin(handler, cfg) {
  return (request, response) => {
    if (!isAdmitted(request, cfg.admittedHosts)) {
      const host = str(request.headers?.host, '');
      writeJson(response, 403, { ok: false, code: 'host_not_admitted', host, error: 'origin not admitted' });
      return;
    }
    return handler(request, response);
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// apply — mount
// ─────────────────────────────────────────────────────────────────────────────

export const inject = ['webServer'];

export function apply(ctx, rawConfig = {}) {
  const cfg = resolveSettings(rawConfig);
  const jwksCache = new Map();

  const store = new TokenStore(ctx, cfg);
  store.jwksCache = jwksCache;
  const quota = new QuotaClient(cfg, store);

  const offs = [];

  // GET /api/sensenova-quota/snapshot — the polled read-only route.
  offs.push(
    ctx.webServer.register({
      kind: 'exact',
      path: '/api/sensenova-quota/snapshot',
      handler: withOrigin(async (request, response) => {
        if (request.method !== undefined && request.method !== 'GET' && request.method !== 'HEAD') {
          writeJson(response, 405, { ok: false, error: 'method not allowed' });
          return;
        }
        const body = await buildSnapshot(store, quota);
        writeJson(response, 200, body, { 'cache-control': 'no-store' });
      }, cfg),
    }),
  );

  // POST /api/sensenova-quota/account — sign in or forget.
  offs.push(
    ctx.webServer.register({
      kind: 'exact',
      path: '/api/sensenova-quota/account',
      handler: withOrigin(async (request, response) => {
        if (request.method !== 'POST') {
          writeJson(response, 405, { ok: false, error: 'method not allowed' });
          return;
        }
        const read = await readJsonBody(request);
        if (!read.ok) {
          writeJson(response, 400, { ok: false, error: read.error });
          return;
        }
        const { action, username, password } = read.value;
        try {
          if (action === 'forget') {
            await store.clear();
            writeJson(response, 200, { ok: true });
            return;
          }
          if (action === 'login') {
            const user = String(username ?? '').trim();
            const pass = String(password ?? '');
            if (user === '' || pass === '') {
              writeJson(response, 400, { ok: false, error: '账号和密码不能为空' });
              return;
            }
            await store.loginFromAccount(user, pass);
            writeJson(response, 200, { ok: true });
            return;
          }
          writeJson(response, 400, { ok: false, error: `unknown action: ${action}` });
        } catch (error) {
          writeJson(response, 200, { ok: false, error: error?.message ?? String(error) });
        }
      }, cfg),
    }),
  );

  ctx.effect(
    () => () => {
      for (const off of offs.splice(0)) {
        try {
          off();
        } catch {
          // already released
        }
      }
    },
    `${NAME}: routes`,
  );
}
