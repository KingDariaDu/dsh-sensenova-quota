/**
 * dsh-sensenova-quota — Client half.
 *
 * Registers locale dictionaries and UI mounts:
 *   - a quota pill in `conversation.input.right`,
 *   - a login + quota card in `plugins.bundle.config`,
 *   - a left-sidebar entry in `sidebar.panellist` + a `main` panel.
 *
 * Styling is INLINE (guaranteed to render) driven by the host theme tokens
 * --dsw-alias-*, which adapt to light/dark automatically. A small injected
 * <style> element adds hover/focus polish and the spinner keyframes; if that
 * injection ever fails the UI still renders correctly (only interactive
 * transitions degrade). This mirrors the reference bundle's approach.
 */
window.__ModuleLoader__.load({
  id: 'dsh-sensenova-quota',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;

    const NS = 'dsh-sensenova-quota';
    const SNAPSHOT_PATH = '/api/sensenova-quota/snapshot';
    const ACCOUNT_PATH = '/api/sensenova-quota/account';

    // ── Locale dictionaries ────────────────────────────────────────────────
    const zh = {
      'panel.title': '商汤 Token Plan 余量',
      'panel.subtitle': '连接商汤控制台',
      'panel.register': '还没有账号？前往官网注册，免费开通 Token Plan 额度',
      'panel.username': '账号',
      'panel.password': '密码',
      'panel.show': '显示',
      'panel.hide': '隐藏',
      'panel.submit': '登录',
      'panel.submitting': '登录中…',
      'panel.forget': '清除已保存的账号',
      'panel.refresh': '刷新',
      'panel.updated': '更新于 {time}',
      'panel.loading': '加载中…',
      'panel.error': '读取失败：{error}',
      'panel.notConfigured': '还没有配置控制台账号。',
      'panel.jwtExpired': '控制台令牌已失效，且无法用已保存的 refresh_token 续期。请重新登录一次。',
      'panel.consoleTransient': '商汤控制台暂时无法读取，通常下一次自动刷新即可恢复。',
      'panel.hostNotAdmitted': '面板是从本插件不提供服务的地址打开的（Host: {host}）。请从 localhost 打开。',
      'panel.plan': '套餐',
      'panel.window5h': '5 小时窗口',
      'panel.window7d': '7 天窗口',
      'panel.limit': '额度',
      'panel.used': '已用',
      'panel.remaining': '剩余',
      'panel.resetAt': '重置于 {time}',
      'panel.grant': '返赠余额 {balance}',
      'panel.grantExpiry': '返赠余额到期 {time}（{balance}）',
      'panel.dedicated': '专属池',
      'panel.default': '通用池',
      'panel.modelLine': '本模型计入此池',
      'panel.modelFallback': '本模型未列入任何池，按平台顺序取第一个池',
      'panel.noPool': '该模型不在 Token Plan 额度池内',
      'panel.account': '账号',
      'panel.planBadge': '额度概览',
      'composer.pillTitle': '商汤 Token Plan 额度',
      'composer.pool5h': '5 小时',
      'composer.pool7d': '每周',
      'composer.stale': '上次数据',
      'composer.noPool': '该模型不在 Token Plan 额度池内',
      'composer.quotaUnknown': '额度未知（未能读到控制台数据）',
      'composer.resetAt': '重置于',
      'composer.prefix': '商汤',
      'sidebar.title': '商汤余量',
      'update.title': '更新',
      'update.check': '检查更新',
      'update.checking': '检查中…',
      'update.checked': '已检查 {time}',
      'update.installed': '已安装版本',
      'update.source': '安装源',
      'update.sourceLinked': '本地链接（link:）',
      'update.sourceNpm': 'npm 注册表',
      'update.sourceGithub': 'GitHub',
      'update.latest': '最新版本 {version}',
      'update.latestBy': '{version}（{date}）',
      'update.upToDate': '已是最新版本',
      'update.newer': '发现新版本 {version}',
      'update.linkedHint': '此插件以本地链接方式安装，DeepSeek Harness 市场不会为它提供更新；请到 GitHub Release 手动获取新版本后重新指向该目录。',
      'update.marketHint': '市场接口当前没有提供此安装源的更新信息。',
      'update.githubChecked': '已对照 GitHub 最新发布 {tag} 检查',
      'update.error': '检查失败：{error}',
      'update.unavailable': '当前环境未能读取更新信息。',
    };
    const en = {
      'panel.title': 'SenseNova Token Plan quota',
      'panel.subtitle': 'Connect SenseNova console',
      'panel.register': 'No account yet? Register and get a free Token Plan quota',
      'panel.username': 'Username',
      'panel.password': 'Password',
      'panel.show': 'Show',
      'panel.hide': 'Hide',
      'panel.submit': 'Sign in',
      'panel.submitting': 'Signing in…',
      'panel.forget': 'Forget saved account',
      'panel.refresh': 'Refresh',
      'panel.updated': 'Updated {time}',
      'panel.loading': 'Loading…',
      'panel.error': 'Read failed: {error}',
      'panel.notConfigured': 'No console account configured yet.',
      'panel.jwtExpired': 'The console token expired and could not be renewed. Sign in again.',
      'panel.consoleTransient': 'The console is temporarily unreadable; the next auto refresh usually recovers.',
      'panel.hostNotAdmitted': 'The panel was opened from an address this plugin does not serve (Host: {host}).',
      'panel.plan': 'Plan',
      'panel.window5h': '5-hour window',
      'panel.window7d': '7-day window',
      'panel.limit': 'Limit',
      'panel.used': 'Used',
      'panel.remaining': 'Remaining',
      'panel.resetAt': 'Resets at {time}',
      'panel.grant': 'Grant balance {balance}',
      'panel.grantExpiry': 'Grant expires {time} ({balance})',
      'panel.dedicated': 'Dedicated pool',
      'panel.default': 'General pool',
      'panel.modelLine': 'This model is counted in this pool',
      'panel.modelFallback': 'This model names no pool; the first pool is shown',
      'panel.noPool': 'This model is not in any Token Plan pool',
      'panel.account': 'Account',
      'panel.planBadge': 'Overview',
      'composer.pillTitle': 'SenseNova Token Plan quota',
      'composer.pool5h': '5h',
      'composer.pool7d': 'Weekly',
      'composer.stale': 'Stale',
      'composer.noPool': 'This model is not in any Token Plan pool',
      'composer.quotaUnknown': 'Quota unknown (could not read the console)',
      'composer.resetAt': 'Resets',
      'composer.prefix': 'SenseNova',
      'sidebar.title': 'SenseNova quota',
      'update.title': 'Update',
      'update.check': 'Check for updates',
      'update.checking': 'Checking…',
      'update.checked': 'Checked {time}',
      'update.installed': 'Installed version',
      'update.source': 'Source',
      'update.sourceLinked': 'Local link (link:)',
      'update.sourceNpm': 'npm registry',
      'update.sourceGithub': 'GitHub',
      'update.latest': 'Latest {version}',
      'update.latestBy': '{version} ({date})',
      'update.upToDate': 'Up to date',
      'update.newer': 'New version {version}',
      'update.linkedHint': 'This plugin is installed as a local link; the DeepSeek Harness market does not offer updates for it. Get a new version from GitHub Releases and re-point the link.',
      'update.marketHint': 'The market API provides no update information for this install source.',
      'update.githubChecked': 'Checked against GitHub latest release {tag}',
      'update.error': 'Check failed: {error}',
      'update.unavailable': 'Update information is unavailable in this environment.',
    };

    // ── Helpers ────────────────────────────────────────────────────────────
    function fmt(n) {
      const num = Number(n) || 0;
      if (num >= 1e6) return `${(num / 1e6).toFixed(1)}M`;
      if (num >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
      return String(num);
    }

    function when(epochSeconds) {
      if (!epochSeconds) return '';
      try {
        return new Date(epochSeconds * 1000).toLocaleString();
      } catch {
        return '';
      }
    }

    function percentOf(window) {
      if (!window || !window.limit) return null;
      return Math.min(100, Math.round((window.used / window.limit) * 100));
    }

    function tierOf(window) {
      const pct = percentOf(window);
      if (pct === null) return 'unknown';
      if (pct >= 100) return 'exhausted';
      if (pct >= 80) return 'low';
      return 'ok';
    }

    function worseTier(a, b) {
      const rank = { exhausted: 3, low: 2, unknown: 1, ok: 0 };
      return (rank[a] ?? 0) >= (rank[b] ?? 0) ? a : b;
    }

    function poolFor(pools, modelId) {
      const list = Array.isArray(pools) ? pools : [];
      const covering = modelId
        ? list.filter((p) => Array.isArray(p.modelIds) && p.modelIds.includes(modelId))
        : [];
      const live = covering.filter((p) => {
        const spent = (w) => w && w.limit > 0 && w.used >= w.limit;
        return !(spent(p.window5h) && spent(p.window7d));
      });
      const preferred = live.find((p) => p.poolType === 'dedicated') ?? live[0];
      if (preferred) return preferred;
      const dedicated = covering.find((p) => p.poolType === 'dedicated');
      if (dedicated) return dedicated;
      if (covering.length > 0) return covering[0];
      return list[0];
    }

    function nextResetOf(windows) {
      let best = null;
      for (const w of windows) {
        if (w?.resetAt && (best === null || w.resetAt < best)) best = w.resetAt;
      }
      return best;
    }

    // The candidate selection: `next` wins over `lastUsed`, but an empty `next`
    // object (the transient frame right after a picker switch, before it carries
    // the new selection) must not shadow a still-usable `lastUsed` — otherwise
    // the pill would hide for owned models exactly on the frames a switch
    // produces. Mirrors the reference bundle's `candidateOf`.
    function candidateOf(projection) {
      const p = projection ?? {};
      const usable = (c) => c !== null && c !== undefined &&
        (typeof c.provider === 'string' || typeof c.model === 'string');
      if (usable(p.next)) return p.next;
      if (usable(p.lastUsed)) return p.lastUsed;
      return undefined;
    }

    // Provider ids this plugin owns the quota for. The user's models are
    // registered under `providers.sensenova` in the profile's llm-pi-ai row,
    // while the reference bundle registers its own `sensenova-token-plan`
    // provider; both are SenseNova console quota, so both count.
    const SENSENOVA_PROVIDER_IDS = new Set(['sensenova', 'sensenova-token-plan']);

    function selectedProviderOf(projection) {
      const provider = candidateOf(projection)?.provider;
      return typeof provider === 'string' && provider !== '' ? provider : undefined;
    }

    function selectedModelOf(projection) {
      const model = candidateOf(projection)?.model;
      return typeof model === 'string' && model !== '' ? model : undefined;
    }

    // ── Polling hook (mirrors the reference `useRemoteRead`) ────────────────
    function usePolling(route, defaultCadenceMs, enabled) {
      const [data, setData] = useState(null);
      const [error, setError] = useState(null);
      const [loadedOnce, setLoadedOnce] = useState(false);
      const [updatedAt, setUpdatedAt] = useState(0);
      const generation = useRef(0);
      const inFlight = useRef(null);

      const load = useCallback(async () => {
        generation.current += 1;
        const mine = generation.current;
        const isCurrent = () => generation.current === mine;
        inFlight.current?.abort?.();
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        inFlight.current = controller;
        try {
          const response = await fetch(route, {
            headers: { accept: 'application/json' },
            cache: 'no-store',
            ...(controller ? { signal: controller.signal } : null),
          });
          if (!isCurrent()) return;
          const body = await response.json().catch(() => null);
          if (!isCurrent()) return;
          setData(body);
          if (body && body.ok === true) setError(null);
          else if (body && body.ok === false) setError(body.error ?? 'unknown');
          else setError(`HTTP ${response.status}`);
          if (body && body.ok === true) setUpdatedAt(Date.now());
        } catch (reason) {
          if (!isCurrent()) return;
          setError(reason?.message ?? String(reason));
        } finally {
          if (isCurrent()) setLoadedOnce(true);
          if (inFlight.current === controller) inFlight.current = null;
        }
      }, [route]);

      useEffect(() => {
        if (!enabled) return undefined;
        void load();
        const timer = setInterval(() => void load(), defaultCadenceMs);
        return () => {
          generation.current += 1;
          inFlight.current?.abort?.();
          clearInterval(timer);
        };
      }, [load, defaultCadenceMs, enabled]);

      return { data, error, loadedOnce, updatedAt, load };
    }

    // ── Theme tokens (host --dsw-alias-*; adapt to light/dark) ─────────────
    const T = {
      bgBase: 'var(--dsw-alias-bg-base, #17171d)',
      bg1: 'var(--dsw-alias-bg-layer-1, #232330)',
      bg2: 'var(--dsw-alias-bg-layer-2, #1b1b24)',
      overlay: 'var(--dsw-alias-bg-overlay, #26262f)',
      border: 'var(--dsw-alias-border-l1, #3a3a48)',
      borderStrong: 'var(--dsw-alias-border-l2, #4c4c5c)',
      brand: 'var(--dsw-alias-brand-primary, #4a9fe0)',
      fg: 'var(--dsw-alias-label-primary, #eef1f6)',
      fg2: 'var(--dsw-alias-label-secondary, #9aa2b4)',
      ok: 'var(--dsw-alias-state-success-primary, #46b06a)',
      warn: 'var(--dsw-alias-state-warn-primary, #d9a441)',
      err: 'var(--dsw-alias-state-error-primary, #e05555)',
      idle: 'var(--dsw-alias-state-idle-primary, #7c8290)',
    };

    // ── Static stylesheet (hover/focus polish + keyframes) ────────────────
    const CSS_ID = 'sensenova-quota-ui';
    const CSS = `
      .${CSS_ID}-btn { transition: background-color .15s ease, border-color .15s ease, transform .05s ease; }
      .${CSS_ID}-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-overlay, #26262f) !important; border-color: var(--dsw-alias-brand-primary, #4a9fe0) !important; }
      .${CSS_ID}-btn:active:not(:disabled) { transform: translateY(1px); }
      .${CSS_ID}-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4a9fe0); outline-offset: 2px; }
      .${CSS_ID}-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4a9fe0) 86%, #000) !important; }
      .${CSS_ID}-input { transition: border-color .15s ease, box-shadow .15s ease; }
      .${CSS_ID}-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #4a9fe0) !important; box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary, #4a9fe0) 22%, transparent); }
      .${CSS_ID}-pill { transition: border-color .15s ease, background-color .15s ease; }
      .${CSS_ID}-pill:hover { border-color: var(--dsw-alias-brand-primary, #4a9fe0) !important; background: var(--dsw-alias-bg-overlay, #26262f) !important; }
      .${CSS_ID}-pill:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4a9fe0); outline-offset: 2px; }
      .${CSS_ID}-fill { transition: width .45s ease, background-color .45s ease; }
      @keyframes ${CSS_ID}-rot { to { transform: rotate(360deg); } }
    `;

    function installStyles() {
      if (typeof document === 'undefined') return () => {};
      try {
        if (document.querySelector(`style[data-sq="${CSS_ID}"]`)) return () => {};
        const style = document.createElement('style');
        style.dataset.sq = CSS_ID;
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => { try { style.remove(); } catch {} };
      } catch {
        return () => {};
      }
    }

    // ── Small building blocks ──────────────────────────────────────────────
    const row = (extra) => ({ display: 'flex', flexDirection: 'column', gap: '6px', ...(extra || {}) });
    const rowHead = { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' };
    const meta = (extra) => ({
      fontSize: '11.5px',
      color: T.fg2,
      fontVariantNumeric: 'tabular-nums',
      ...(extra || {}),
    });

    // ── Quota window row ───────────────────────────────────────────────────
    function QuotaRow({ window, label, tt }) {
      if (!window) {
        return h('div', { style: row() },
          h('div', { style: rowHead },
            h('span', { style: { fontSize: '12px', fontWeight: 600, color: T.fg2 } }, label),
            h('span', { style: { fontSize: '13px', fontWeight: 700, color: T.fg2, fontVariantNumeric: 'tabular-nums' } }, '—'),
          ),
          h('div', { style: { height: '7px', borderRadius: '999px', background: T.bg1, border: `1px solid ${T.border}`, overflow: 'hidden' } }),
          h('div', { style: meta() }, '—'),
        );
      }
      const pct = percentOf(window);
      const tier = tierOf(window);
      const pctColor = tier === 'exhausted' ? T.err : tier === 'low' ? T.warn : tier === 'ok' ? T.ok : T.fg2;
      const fill = tier === 'exhausted' ? T.err : tier === 'low' ? T.warn : T.ok;
      return h('div', { style: row() },
        h('div', { style: rowHead },
          h('span', { style: { fontSize: '12px', fontWeight: 600, color: T.fg2 } }, label),
          h('span', { style: { fontSize: '13px', fontWeight: 700, color: pctColor, fontVariantNumeric: 'tabular-nums' } },
            pct === null ? '—' : `${pct}%`),
        ),
        h('div', { style: { height: '7px', borderRadius: '999px', background: T.bg1, border: `1px solid ${T.border}`, overflow: 'hidden' } },
          pct === null ? null : h('div', {
            className: `${CSS_ID}-fill`,
            style: { height: '100%', borderRadius: '999px', width: `${pct}%`, background: fill },
          }),
        ),
        h('div', { style: meta() },
          `${tt('panel.used')} ${fmt(window.used)} / ${tt('panel.remaining')} ${fmt(window.remaining)}`,
          window.resetAt ? ` · ${tt('panel.resetAt').replace('{time}', when(window.resetAt))}` : '',
        ),
      );
    }

    // ── Quota popover ──────────────────────────────────────────────────────
    function QuotaPopover({ tt, title, stale, pool, model, onClose }) {
      const poolLine = pool
        ? `${pool.name || '—'} · ${pool.poolType === 'dedicated' ? tt('panel.dedicated') : tt('panel.default')} · ${
            model && Array.isArray(pool.modelIds) && pool.modelIds.includes(model)
              ? tt('panel.modelLine')
              : tt('panel.modelFallback')
          }`
        : null;
      const grant = pool?.grantBalance ?? 0;
      const grantExpiry = pool?.nearestGrantExpiry ?? null;
      const footnote = grant > 0
        ? `${tt('panel.grant').replace('{balance}', fmt(grant))}${
            grantExpiry
              ? ` · ${tt('panel.grantExpiry').replace('{time}', when(grantExpiry)).replace('{balance}', fmt(pool?.nearestGrantExpiringBalance ?? 0))}`
              : ''
          }`
        : null;
      return h('div', {
        style: {
          position: 'fixed', zIndex: 1000, right: '24px', bottom: '64px',
          width: '340px', maxWidth: 'calc(100vw - 32px)',
          background: T.overlay, border: `1px solid ${T.borderStrong}`,
          borderRadius: '14px', boxShadow: '0 12px 40px rgba(0,0,0,.32)',
          padding: '14px 16px', fontSize: '12px', color: T.fg,
        },
        onClick: (e) => e.stopPropagation(),
      },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
          h('span', { style: { fontWeight: 650 } }, title),
          h('button', {
            style: { color: T.fg2, cursor: 'pointer', fontSize: '13px', lineHeight: 1, border: 0, background: 'transparent', padding: '2px', borderRadius: '6px' },
            type: 'button', onClick: onClose, 'aria-label': 'close',
          }, '✕'),
        ),
        poolLine ? h('div', { style: meta({ marginTop: '2px' }) }, poolLine) : null,
        h('div', { style: { marginTop: '8px' } },
          h(QuotaRow, { tt, label: tt('panel.window5h'), window: pool?.window5h ?? null }),
          h(QuotaRow, { tt, label: tt('panel.window7d'), window: pool?.window7d ?? null }),
        ),
        footnote ? h('div', { style: meta({ marginTop: '8px' }) }, footnote) : null,
        stale ? h('div', { style: meta({ marginTop: '6px' }) }, `⚠ ${tt('composer.stale')}`) : null,
      );
    }

    // ── Composer pill ──────────────────────────────────────────────────────
    function TokenPlanPill({ tt, model }) {
      const { data, error, loadedOnce, updatedAt, load } = usePolling(SNAPSHOT_PATH, 60000, true);
      const [open, setOpen] = useState(false);
      const [hover, setHover] = useState(false);
      const toggle = useCallback(() => setOpen((w) => !w), []);
      const close = useCallback(() => setOpen(false), []);
      const pools = data?.pools?.pools ?? [];
      const pool = poolFor(pools, model);
      const w5 = pool?.window5h ?? null;
      const w7 = pool?.window7d ?? null;
      const tier = worseTier(tierOf(w5), tierOf(w7));
      const p5 = percentOf(w5);
      const p7 = percentOf(w7);
      const now = Date.now();
      const stale = error !== null || (updatedAt > 0 && now - updatedAt > 90000);
      const resetTime = nextResetOf([w5?.resetAt, w7?.resetAt]);
      const noPoolReason = data !== null ? tt('composer.noPool') : tt('composer.quotaUnknown');
      const poolTitle = pool ? String(pool.name ?? '') : loadedOnce ? noPoolReason : null;
      const title = [
        tt('composer.pillTitle'),
        poolTitle,
        resetTime ? `${tt('composer.resetAt')} ${when(resetTime)}` : null,
        stale ? tt('composer.stale') : null,
      ].filter(Boolean).join(' · ');

      const dotColor = tier === 'exhausted' ? T.err : tier === 'low' ? T.warn : T.ok;

      return h('div', { style: { position: 'relative' } },
        h('button', {
          className: `${CSS_ID}-pill`,
          onClick: toggle,
          title,
          'aria-label': title,
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
          style: {
            display: 'inline-flex', alignItems: 'center', gap: '7px',
            height: '26px', padding: '0 10px', borderRadius: '999px',
            fontSize: '11px', fontWeight: 550, lineHeight: 1,
            color: T.fg, background: T.bg1,
            border: `1px solid ${hover ? T.brand : T.border}`,
            cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
          },
        },
          h('span', { style: { width: '7px', height: '7px', borderRadius: '50%', flex: 'none', background: dotColor } }),
          h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, `${tt('composer.prefix')} · 5h ${p5 === null ? '—' : p5 + '%'}`),
          h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, ` · 7d ${p7 === null ? '—' : p7 + '%'}`),
        ),
        open
          ? h(QuotaPopover, {
              tt,
              title: tt('composer.pillTitle'),
              stale,
              pool,
              model,
              onClose: close,
            })
          : null,
      );
    }

    function ComposerUsagePill(props) {
      const { tt, useProjection } = props;
      const projection = (useProjection ?? (() => undefined))('modelSelection');
      const provider = selectedProviderOf(projection);
      if (!SENSENOVA_PROVIDER_IDS.has(provider)) {
        // No SenseNova model is selected (another vendor, or none yet) —
        // hide the pill entirely. Matches the reference bundle, which only
        // renders for the provider ids it owns the quota for.
        return null;
      }
      const model = selectedModelOf(projection);
      return h(TokenPlanPill, { tt, model });
    }

    // ── Buttons / inputs (shared inline styles) ────────────────────────────
    function btnStyle(primary, busy) {
      return {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
        fontSize: '12.5px', fontWeight: 550, color: primary ? '#fff' : T.fg,
        background: primary ? T.brand : T.bg2,
        border: `1px solid ${primary ? 'transparent' : T.borderStrong}`,
        borderRadius: '8px', padding: '7px 14px',
        cursor: busy ? 'default' : 'pointer',
        userSelect: 'none', whiteSpace: 'nowrap',
        opacity: busy ? '.55' : 1,
      };
    }

    const inputStyle = {
      width: '100%', boxSizing: 'border-box',
      fontSize: '13px', color: T.fg,
      background: T.bg2, border: `1px solid ${T.borderStrong}`,
      borderRadius: '8px', padding: '8px 11px',
    };

    // ── Update check (market Update API v1 + GitHub fallback) ─────────────
    // The market's /dsh-market/api/v1/updates endpoint returns the real status
    // for npm / github / file-with-online-source installs, but for a `link:`
    // install it reports { kind: 'linked', latest: null, updateAvailable: false }
    // and never offers an update. Since this plugin IS installed as a local
    // link, we additionally resolve the GitHub latest release directly so the
    // "check for updates" control still has something to say.
    const MARKET_PKG_NAME = 'dsh-sensenova-quota';
    const MARKET_UPDATES_URL = '/dsh-market/api/v1/updates';
    const MARKET_CAPABILITIES_URL = '/dsh-market/api/v1/capabilities';
    const GITHUB_RELEASES_URL =
      'https://api.github.com/repos/KingDariaDu/dsh-sensenova-quota/releases/latest';

    async function fetchJson(url, options) {
      const response = await fetch(url, {
        headers: { accept: 'application/json', ...(options?.headers || {}) },
        cache: 'no-store',
        ...(options || {}),
      });
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status}`);
        err.status = response.status;
        try {
          const body = await response.json().catch(() => null);
          if (body?.error) err.message = `${err.message}: ${body.error}`;
        } catch {}
        throw err;
      }
      return response.json().catch(() => null);
    }

    function formatVersionTag(tag) {
      return String(tag || '').replace(/^v/, '');
    }

    async function fetchMarketStatus() {
      // Feature-detect then query. A missing /api/v1 (older market) must not
      // make the whole control unusable — it just means "no market support".
      try {
        const caps = await fetchJson(MARKET_CAPABILITIES_URL);
        const features = caps?.features ?? {};
        if (features.check !== true) {
          return { source: 'market', supported: false };
        }
        const status = await fetchJson(`${MARKET_UPDATES_URL}?name=${encodeURIComponent(MARKET_PKG_NAME)}&force=1`);
        const pkg = status?.package;
        if (!pkg) return { source: 'market', supported: true, status: null };
        return {
          source: 'market',
          supported: true,
          kind: pkg.source ?? null,
          installed: pkg.installedVersion ?? null,
          latest: pkg.latestVersion ?? null,
          updateAvailable: pkg.updateAvailable === true,
        };
      } catch (error) {
        if (error?.status === 401 || error?.status === 404) {
          return { source: 'market', supported: true, status: null };
        }
        throw error;
      }
    }

    async function fetchGithubLatest() {
      const release = await fetchJson(GITHUB_RELEASES_URL);
      return {
        tag: release?.tag_name ?? null,
        version: formatVersionTag(release?.tag_name),
        name: release?.name ?? null,
        publishedAt: release?.published_at ?? null,
      };
    }

    // ── Update check component ────────────────────────────────────────────
    function UpdateCheck({ tt }) {
      const [busy, setBusy] = useState(false);
      const [result, setResult] = useState(null);
      const [error, setError] = useState(null);

      const run = useCallback(async () => {
        setBusy(true);
        setError(null);
        const market = await fetchMarketStatus().catch((e) => ({ marketError: e }));
        let github = null;
        if (!market || market.marketError) {
          try {
            github = await fetchGithubLatest();
          } catch {}
        }
        setResult({ market: market?.marketError ? null : market, github });
        if (market?.marketError) setError(market.marketError.message);
        setBusy(false);
      }, []);

      const market = result?.market ?? null;
      const github = result?.github ?? null;

      const marketLine =
        market?.supported === false
          ? tt('update.marketHint')
          : market?.kind === 'linked'
            ? `${tt('update.source')}: ${tt('update.sourceLinked')}`
            : market?.kind === 'npm'
              ? `${tt('update.source')}: ${tt('update.sourceNpm')}`
              : market?.kind === 'github'
                ? `${tt('update.source')}: ${tt('update.sourceGithub')}`
                : null;

      const githubLine = github?.tag
        ? `${tt('update.githubChecked').replace('{tag}', github.tag)}`
        : null;

      const infoLine = market?.kind === 'linked'
        ? tt('update.linkedHint')
        : market?.updateAvailable
          ? tt('update.newer').replace('{version}', market.latest ?? '')
          : market?.supported === true
            ? tt('update.upToDate')
            : githubLine;

      return h('div', {
        style: {
          background: T.bg1, border: `1px solid ${T.border}`, borderRadius: '12px',
          padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px',
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
          h('span', { style: { fontSize: '12px', fontWeight: 650 } }, tt('update.title')),
          h('button', {
            className: `${CSS_ID}-btn`,
            style: btnStyle(false, busy),
            type: 'button', disabled: busy, onClick: () => void run(),
          },
            busy ? tt('update.checking') : tt('update.check')),
        ),
        result
          ? h('div', { style: meta() },
              [
                marketLine,
                market?.installed ? `${tt('update.installed')}: v${market.installed}` : null,
                market?.latest ? `${tt('update.latest').replace('{version}', `v${market.latest}`)}` : null,
                githubLine,
                infoLine,
                error ? tt('update.error').replace('{error}', error) : null,
              ].filter(Boolean).join(' · '))
          : null,
      );
    }

    // ── Plugin config card (login + quota) ─────────────────────────────────
    function AccountForm({ tt, onSaved, onForget, loggedIn, username }) {
      const [user, setUser] = useState(username ?? '');
      const [pass, setPass] = useState('');
      const [show, setShow] = useState(false);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);

      const submit = useCallback(async () => {
        setBusy(true);
        setError(null);
        try {
          const response = await fetch(ACCOUNT_PATH, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            cache: 'no-store',
            body: JSON.stringify({ action: 'login', username: user, password: pass }),
          });
          const body = await response.json().catch(() => null);
          if (body?.ok === true) {
            setPass('');
            onSaved?.();
          } else {
            setError(body?.error ?? `HTTP ${response.status}`);
          }
        } catch (reason) {
          setError(reason?.message ?? String(reason));
        } finally {
          setBusy(false);
        }
      }, [user, pass, onSaved]);

      const forget = useCallback(async () => {
        setBusy(true);
        setError(null);
        try {
          const response = await fetch(ACCOUNT_PATH, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            cache: 'no-store',
            body: JSON.stringify({ action: 'forget' }),
          });
          const body = await response.json().catch(() => null);
          if (body?.ok === true) onForget?.();
          else setError(body?.error ?? `HTTP ${response.status}`);
        } catch (reason) {
          setError(reason?.message ?? String(reason));
        } finally {
          setBusy(false);
        }
      }, [onForget]);

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        h('div', { style: { fontSize: '13.5px', fontWeight: 650 } }, tt('panel.subtitle')),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
          h('label', { style: { fontSize: '11.5px', fontWeight: 600, color: T.fg2 } }, tt('panel.username')),
          h('input', {
            className: `${CSS_ID}-input`,
            style: inputStyle,
            placeholder: tt('panel.username'),
            value: user,
            onChange: (e) => setUser(e.target.value),
            autoComplete: 'username',
          }),
        ),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
          h('label', { style: { fontSize: '11.5px', fontWeight: 600, color: T.fg2 } }, tt('panel.password')),
          h('div', { style: { display: 'flex', gap: '8px' } },
            h('input', {
              className: `${CSS_ID}-input`,
              style: inputStyle,
              placeholder: tt('panel.password'),
              type: show ? 'text' : 'password',
              value: pass,
              onChange: (e) => setPass(e.target.value),
              onKeyDown: (e) => { if (e.key === 'Enter') void submit(); },
              autoComplete: 'current-password',
            }),
            h('button', {
              className: `${CSS_ID}-btn`,
              style: btnStyle(false, false),
              type: 'button', onClick: () => setShow((s) => !s),
            }, show ? tt('panel.hide') : tt('panel.show')),
          ),
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('button', {
            className: `${CSS_ID}-btn ${CSS_ID}-btn-primary`,
            style: btnStyle(true, busy),
            type: 'button', disabled: busy, onClick: () => void submit(),
          },
            busy ? h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', border: `2px solid rgba(255,255,255,.6)`, borderTopColor: 'transparent', animation: `${CSS_ID}-rot .7s linear infinite` } }) : null,
            busy ? tt('panel.submitting') : tt('panel.submit')),
          loggedIn
            ? h('button', {
                className: `${CSS_ID}-btn`,
                style: btnStyle(false, busy),
                type: 'button', disabled: busy, onClick: () => void forget(),
              }, tt('panel.forget'))
            : null,
        ),
        error ? h('div', {
          style: {
            fontSize: '12px', color: T.err,
            background: `color-mix(in srgb, ${T.err} 10%, transparent)`,
            border: `1px solid color-mix(in srgb, ${T.err} 30%, transparent)`,
            borderRadius: '8px', padding: '8px 10px',
          },
        }, error) : null,
      );
    }

    function PanelPage({ tt }) {
      const { data, error, loadedOnce, updatedAt, load } = usePolling(SNAPSHOT_PATH, 60000, true);
      const [busy, setBusy] = useState(false);
      const refresh = useCallback(async () => {
        setBusy(true);
        try { await load(); } finally { setBusy(false); }
      }, [load]);

      const auth = data?.auth;
      const loggedIn = data?.loggedIn === true;
      const pools = data?.pools;
      const err = data?.ok === false ? data.error : error;

      const rootStyle = {
        fontSize: '13px', lineHeight: 1.6, color: T.fg,
        fontFamily: 'inherit', WebkitFontSmoothing: 'antialiased',
        display: 'flex', flexDirection: 'column', gap: '10px',
      };

      let body;
      if (!loadedOnce) {
        body = h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', color: T.fg2, fontSize: '12.5px', padding: '20px 0' } },
          h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', border: `2px solid ${T.fg2}`, borderTopColor: 'transparent', animation: `${CSS_ID}-rot .7s linear infinite` } }),
          tt('panel.loading'),
        );
      } else if (!loggedIn) {
        body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
          h('div', { style: { background: T.bg1, border: `1px solid ${T.border}`, borderRadius: '12px', padding: '16px' } },
            h(AccountForm, {
              tt,
              loggedIn: false,
              username: auth?.username ?? '',
              onSaved: () => void load(),
              onForget: () => void load(),
            }),
          ),
          h(UpdateCheck, { tt }),
        );
      } else {
        body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' } },
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
              h('div', { style: { fontSize: '15px', fontWeight: 650, letterSpacing: '.2px' } }, tt('panel.title')),
              pools?.plan?.name
                ? h('div', { style: { fontSize: '12px', color: T.fg2, marginTop: '2px' } }, `${tt('panel.plan')} · ${pools.plan.name}`)
                : null,
            ),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
              h('span', {
                style: {
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  fontSize: '11px', fontWeight: 600, color: T.brand,
                  background: `color-mix(in srgb, ${T.brand} 14%, transparent)`,
                  border: `1px solid color-mix(in srgb, ${T.brand} 30%, transparent)`,
                  borderRadius: '999px', padding: '3px 10px',
                },
              }, tt('panel.planBadge')),
              h('button', {
                className: `${CSS_ID}-btn`,
                style: btnStyle(false, busy),
                onClick: () => void refresh(), disabled: busy,
              },
                busy ? h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', border: `2px solid ${T.fg2}`, borderTopColor: 'transparent', animation: `${CSS_ID}-rot .7s linear infinite` } }) : null,
                tt('panel.refresh')),
            ),
          ),
          h('div', {
            style: {
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '12px',
            },
          },
            (pools?.pools ?? []).map((pool) => {
              const dedicated = pool.poolType === 'dedicated';
              return h('div', {
                key: pool.id ?? pool.name,
                style: {
                  background: T.bg2, border: `1px solid ${T.border}`,
                  borderRadius: '12px', padding: '14px 16px',
                  display: 'flex', flexDirection: 'column', gap: '10px',
                },
              },
                h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
                  h('span', { style: { fontWeight: 650, fontSize: '13px' } }, pool.name || '—'),
                  h('span', {
                    style: {
                      fontSize: '10.5px', fontWeight: 600, letterSpacing: '.3px', textTransform: 'uppercase',
                      color: dedicated ? T.brand : T.fg2,
                      background: T.bg1,
                      border: `1px solid ${dedicated ? `color-mix(in srgb, ${T.brand} 40%, transparent)` : T.border}`,
                      borderRadius: '999px', padding: '2px 8px', whiteSpace: 'nowrap',
                    },
                  }, dedicated ? tt('panel.dedicated') : tt('panel.default')),
                ),
                h(QuotaRow, { tt, label: tt('panel.window5h'), window: pool.window5h }),
                h(QuotaRow, { tt, label: tt('panel.window7d'), window: pool.window7d }),
                (pool.grantBalance ?? 0) > 0
                  ? h('div', { style: meta({ marginTop: '2px' }) },
                      tt('panel.grant').replace('{balance}', fmt(pool.grantBalance)))
                  : null,
              );
            }),
          ),
          h('div', { style: { background: T.bg1, border: `1px solid ${T.border}`, borderRadius: '12px', padding: '14px 16px' } },
            h('div', { style: { fontSize: '11.5px', fontWeight: 600, color: T.fg2, marginBottom: '10px' } }, tt('panel.account')),
            h(AccountForm, {
              tt,
              loggedIn: true,
              username: auth?.username ?? '',
              onSaved: () => void load(),
              onForget: () => void load(),
            }),
          ),
          h(UpdateCheck, { tt }),
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11px', color: T.fg2 } },
            updatedAt
              ? h('span', null, tt('panel.updated').replace('{time}', new Date(updatedAt).toLocaleTimeString()))
              : h('span', null, ''),
            err ? h('span', {
              style: {
                fontSize: '12px', color: T.err,
                background: `color-mix(in srgb, ${T.err} 10%, transparent)`,
                border: `1px solid color-mix(in srgb, ${T.err} 30%, transparent)`,
                borderRadius: '8px', padding: '2px 8px',
              },
            }, tt('panel.error').replace('{error}', err)) : null,
          ),
        );
      }

      return h('div', { style: rootStyle }, body);
    }

    // ── Sidebar glyph + main panel registration ───────────────────────────
    const PANEL_ID = `${NS}-panel`;

    function QuotaSidebarIcon() {
      return h('svg', {
        width: 16,
        height: 16,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        focusable: false,
      },
        h('rect', { x: 1.5, y: 1.5, width: 13, height: 13, rx: 2.5 }),
        h('path', { d: 'M4 10.5l2.5-2.5 2 2 3-3' }),
        h('path', { d: 'M4 5.5h.01M12 5.5h.01' }),
      );
    }

    function SidebarPanelPage(props) {
      const { tt } = props;
      return h('div', {
        style: {
          padding: '20px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          maxWidth: '860px',
          height: '100%',
          overflowY: 'auto',
          boxSizing: 'border-box',
          fontSize: '13px',
          lineHeight: 1.6,
          color: T.fg,
          fontFamily: 'inherit',
        },
      },
        h('div', { style: { fontSize: '16px', fontWeight: 650, letterSpacing: '.2px' } }, tt('panel.title')),
        h('div', { style: { fontSize: '12px', color: T.fg2, marginTop: '-4px' } }, tt('panel.subtitle')),
        h(PanelPage, { tt }),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          try {
            return ctx.locale.register(NS, { zh, en });
          } catch {
            return () => {};
          }
        }, `${NS}: dictionaries`);

        let translate = (key) => key;
        try {
          translate = ctx.locale.bind(NS);
        } catch {}
        const tt = (key) => {
          try {
            return translate(key);
          } catch {
            return key;
          }
        };

        const disposers = [];

        // Inject the polish stylesheet into <head> (dsh-im proven pattern).
        disposers.push(installStyles());

        try {
          disposers.push(
            ctx.slots.inject('plugins.bundle.config', () =>
              ctx.slots.register(
                {
                  name: 'plugins.bundle.config',
                  key: NS,
                  locale: NS,
                  inject: () => ({ tt, localeSubscribe: ctx.locale.subscribe.bind(ctx.locale) }),
                },
                PanelPage,
              ),
            ),
          );
        } catch (error) {
          console.warn(`[${NS}] config card registration failed:`, error);
        }

        try {
          disposers.push(
            ctx.slots.inject('conversation.input.right', () =>
              ctx.slots.register(
                {
                  name: 'conversation.input.right',
                  id: `${NS}-composer-pill`,
                  locale: NS,
                  order: 4,
                  inject: () => ({ tt }),
                },
                ComposerUsagePill,
              ),
            ),
          );
        } catch (error) {
          console.warn(`[${NS}] composer pill registration failed:`, error);
        }

        // Left-sidebar entry: an icon in `sidebar.panellist` and a matching
        // `main` panel, so the quota page is reachable without navigating the
        // Plugins detail page. Mirrors the pattern used by dsh-im / dshmarket.
        try {
          if (typeof ctx.inject === 'function') {
            disposers.push(
              ctx.inject(['layout'], (pageCtx) => {
                const offPanel = pageCtx.slots.register(
                  {
                    name: 'main',
                    key: PANEL_ID,
                    locale: NS,
                    inject: () => ({ tt, localeSubscribe: ctx.locale.subscribe.bind(ctx.locale) }),
                  },
                  SidebarPanelPage,
                );
                const offRow = pageCtx.slots.inject('sidebar.panellist', () =>
                  pageCtx.slots.register(
                    {
                      name: 'sidebar.panellist',
                      id: PANEL_ID,
                      order: 4,
                      label: () => tt('sidebar.title'),
                      locale: NS,
                    },
                    QuotaSidebarIcon,
                  ),
                );
                return () => {
                  if (typeof offRow === 'function') offRow();
                  if (typeof offPanel === 'function') offPanel();
                };
              }),
            );
          } else {
            console.warn(`[${NS}] sidebar entry skipped: no ctx.inject`);
          }
        } catch (error) {
          console.warn(`[${NS}] sidebar entry registration failed:`, error);
        }

        ctx.effect(
          () => () => {
            for (const dispose of disposers.splice(0)) {
              try {
                dispose();
              } catch {}
            }
          },
          `${NS}: ui mounts`,
        );
      },
    };
  },
});
