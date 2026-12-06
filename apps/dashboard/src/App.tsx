import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';

import { createAdminClient } from './api';
import { AuditDetailDrawer, AuditTab } from './components/AuditTab';
import { DonationsTab } from './components/DonationsTab';
import { DonorDetailDrawer, SyncNikDrawer } from './components/DonorDrawers';
import { DonorsTab } from './components/DonorsTab';
import { FishCreatorDrawer, FishEditorDrawer } from './components/FishDrawers';
import { FishTab } from './components/FishTab';
import { OverviewTab } from './components/OverviewTab';
import {
  CloseIcon,
  Drawer,
  EyeIcon,
  EyeOffIcon,
  IosSwitch,
  MenuIcon,
  MoonIcon,
  NavIcon,
  RefreshIcon,
  SunIcon,
} from './components/UiPrimitives';
import { WebhookDetailDrawer, WebhooksTab } from './components/WebhooksTab';
import { STRINGS, timeFormat } from './i18n';
import type {
  AdminCatalog,
  AdminWebhook,
  AuditEntry,
  BigAquariumResponse,
  DashboardStatsResponse,
  DonationFilters,
  DonorFilters,
  FishFilters,
  Lang,
  TabId,
  Theme,
  WebhookFilters,
} from './types';

const TOKEN_KEY = 'aquarium-admin-token';
const ACTOR_KEY = 'aquarium-admin-actor';
const THEME_KEY = 'aquarium-theme';
const LANG_KEY = 'aquarium-lang';
const REFRESH_MS = 30_000;
const TOAST_MS = 4_000;

type DrawerState =
  | { kind: 'none' }
  | { kind: 'fish-edit'; fishId: string }
  | {
      kind: 'fish-new';
      presetDonor: {
        id: string;
        name: string | null;
        nik: string | null;
        publicSlug?: string | null;
      } | null;
    }
  | { kind: 'donor-detail'; donorId: string }
  | { kind: 'sync-nik' }
  | { kind: 'webhook-detail'; webhook: AdminWebhook }
  | { kind: 'audit-detail'; entry: AuditEntry };

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSession(key: string, value: string | null): void {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function initialTab(): TabId {
  const hash = window.location.hash.slice(1);
  if (
    hash === 'fish' ||
    hash === 'donors' ||
    hash === 'donations' ||
    hash === 'webhooks' ||
    hash === 'audit' ||
    hash === 'overview'
  ) {
    return hash;
  }
  return 'overview';
}

export function App() {
  const [token, setToken] = useState<string | null>(() => readSession(TOKEN_KEY));
  const [actor, setActor] = useState<string>(() => readSession(ACTOR_KEY) ?? '');
  const [gateTokenInput, setGateTokenInput] = useState('');
  const [gateActorInput, setGateActorInput] = useState(() => readSession(ACTOR_KEY) ?? '');
  const [gateError, setGateError] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [lang, setLang] = useState<Lang>(() => (readPref(LANG_KEY) === 'id' ? 'id' : 'en'));
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = readPref(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewData, setOverviewData] = useState<DashboardStatsResponse | null>(null);
  const [exhibition, setExhibition] = useState<BigAquariumResponse | null>(null);
  const [catalog, setCatalog] = useState<AdminCatalog | null>(null);
  const [bannerError, setBannerError] = useState('');
  const [refreshSignal, setRefreshSignal] = useState(0);

  const [fishFilters, setFishFilters] = useState<FishFilters>({
    search: '',
    tier: '',
    species: '',
    status: 'active',
    source: 'all',
    mood: 'all',
  });
  const [donorFilters, setDonorFilters] = useState<DonorFilters>({
    search: '',
    tier: '',
    source: 'all',
    sort: 'newest',
  });
  const [donationFilters, setDonationFilters] = useState<DonationFilters>({
    search: '',
    status: 'all',
    source: 'all',
  });
  const [webhookFilters, setWebhookFilters] = useState<WebhookFilters>({
    status: 'all',
    search: '',
  });

  const [drawer, setDrawer] = useState<DrawerState>({ kind: 'none' });
  const [toastState, setToastState] = useState<{
    message: string;
    kind: 'good' | 'critical';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const skipInitialStatsRef = useRef(false);
  const tokenRef = useRef(token);
  const actorRef = useRef(actor);
  tokenRef.current = token;
  actorRef.current = actor;

  const t = useCallback((key: string) => STRINGS[lang][key] ?? STRINGS.en[key] ?? key, [lang]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writePref(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    writePref(LANG_KEY, lang);
  }, [lang]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const scheduleToastDismiss = useCallback(() => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastState(null), TOAST_MS);
  }, []);

  const pauseToastDismiss = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const showToast = useCallback(
    (message: string, kind: 'good' | 'critical' = 'good') => {
      setToastState({ message, kind });
      scheduleToastDismiss();
    },
    [scheduleToastDismiss],
  );

  const handleUnauthorized = useCallback((message?: string) => {
    setToken(null);
    writeSession(TOKEN_KEY, null);
    setDrawer({ kind: 'none' });
    setSidebarOpen(false);
    setGateError(message ?? 'Your admin session expired. Enter the token again.');
  }, []);

  const client = useMemo(
    () =>
      createAdminClient(
        () => tokenRef.current,
        () => actorRef.current,
        handleUnauthorized,
      ),
    [handleUnauthorized],
  );

  const loadExhibition = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/big-aquarium?limit=15', { cache: 'no-store' });
      if (!res.ok) return;
      const body = (await res.json()) as { data?: BigAquariumResponse };
      if (body.data) setExhibition(body.data);
    } catch {
      /* ignore transient */
    }
  }, []);

  const loadStats = useCallback(async () => {
    if (!tokenRef.current) return;
    setRefreshing(true);
    try {
      const res = await fetch('/api/v1/admin/stats', {
        headers: { 'x-admin-token': tokenRef.current, accept: 'application/json' },
        cache: 'no-store',
      });
      const body = (await res.json().catch(() => null)) as {
        data?: DashboardStatsResponse;
        error?: { message?: string };
      } | null;

      if (res.status === 401) {
        handleUnauthorized('That token was rejected.');
        return;
      }
      if (!res.ok || !body?.data) {
        const message = body?.error?.message ?? `Request failed (${res.status})`;
        if (res.status === 503) {
          handleUnauthorized(message);
          return;
        }
        setBannerError(message);
        return;
      }
      setBannerError('');
      setOverviewData(body.data);
      setGateError('');
      void loadExhibition();
    } catch {
      setBannerError('Cannot reach the Game API. Retrying automatically.');
    } finally {
      setRefreshing(false);
    }
  }, [handleUnauthorized, loadExhibition]);

  const ensureCatalog = useCallback(async (): Promise<AdminCatalog | null> => {
    if (catalog) return catalog;
    try {
      const loaded = await client.request<AdminCatalog>('GET', '/catalog');
      setCatalog(loaded);
      return loaded;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load catalog', 'critical');
      return null;
    }
  }, [catalog, client, showToast]);

  useEffect(() => {
    if (!token) return;
    if (skipInitialStatsRef.current) {
      skipInitialStatsRef.current = false;
      void loadExhibition();
    } else {
      void loadStats();
    }
    void ensureCatalog();
  }, [token, loadStats, loadExhibition, ensureCatalog]);

  useEffect(() => {
    if (!token || !autoRefresh || activeTab !== 'overview') return;
    const id = window.setInterval(() => {
      if (!document.hidden && drawer.kind === 'none') {
        void loadStats();
      }
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [token, autoRefresh, activeTab, drawer.kind, loadStats]);

  useEffect(() => {
    const onHash = () => setActiveTab(initialTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!sidebarOpen || drawer.kind !== 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen, drawer.kind]);

  const switchTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
    setSidebarOpen(false);
    if (window.location.hash !== `#${tab}`) window.location.hash = tab;
  }, []);

  const handleNavigate = useCallback(
    (
      tab: TabId,
      opts?: {
        fish?: Partial<FishFilters>;
        donors?: Partial<DonorFilters>;
        donations?: Partial<DonationFilters>;
        webhooks?: Partial<WebhookFilters>;
      },
    ) => {
      if (opts?.fish) {
        setFishFilters({
          search: '',
          tier: '',
          species: '',
          status: 'active',
          source: 'all',
          mood: 'all',
          ...opts.fish,
        });
      }
      if (opts?.donors) {
        setDonorFilters({
          search: '',
          tier: '',
          source: 'all',
          sort: 'newest',
          ...opts.donors,
        });
      }
      if (opts?.donations) {
        setDonationFilters({
          search: '',
          status: 'all',
          source: 'all',
          ...opts.donations,
        });
      }
      if (opts?.webhooks) {
        setWebhookFilters({
          status: 'all',
          search: '',
          ...opts.webhooks,
        });
      }
      switchTab(tab);
    },
    [switchTab],
  );

  const openFishEditor = useCallback(
    async (fishId: string) => {
      const cat = await ensureCatalog();
      if (cat) setDrawer({ kind: 'fish-edit', fishId });
    },
    [ensureCatalog],
  );

  const openFishCreator = useCallback(
    async (
      presetDonor: {
        id: string;
        name: string | null;
        nik: string | null;
        publicSlug?: string | null;
      } | null = null,
    ) => {
      const cat = await ensureCatalog();
      if (cat) setDrawer({ kind: 'fish-new', presetDonor });
    },
    [ensureCatalog],
  );

  const openDonorDetail = useCallback(
    async (donorId: string) => {
      const cat = await ensureCatalog();
      if (cat) setDrawer({ kind: 'donor-detail', donorId });
    },
    [ensureCatalog],
  );

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    const nextToken = gateTokenInput.trim();
    const nextActor = gateActorInput.trim().slice(0, 32);
    if (!nextToken) return;

    setSigningIn(true);
    setGateError('');
    try {
      const res = await fetch('/api/v1/admin/stats', {
        headers: { 'x-admin-token': nextToken, accept: 'application/json' },
        cache: 'no-store',
      });
      const body = (await res.json().catch(() => null)) as {
        data?: DashboardStatsResponse;
        error?: { message?: string };
      } | null;

      if (res.status === 401) {
        setGateError('That admin token was rejected.');
        return;
      }
      if (!res.ok || !body?.data) {
        setGateError(body?.error?.message ?? `Sign-in failed (${res.status})`);
        return;
      }

      setGateTokenInput('');
      setShowToken(false);
      skipInitialStatsRef.current = true;
      setOverviewData(body.data);
      writeSession(TOKEN_KEY, nextToken);
      writeSession(ACTOR_KEY, nextActor);
      setActor(nextActor);
      setToken(nextToken);
    } catch {
      setGateError('Cannot reach the Game API. Check that the server is running.');
    } finally {
      setSigningIn(false);
    }
  }

  function handleSignOut() {
    setToken(null);
    setOverviewData(null);
    setDrawer({ kind: 'none' });
    setSidebarOpen(false);
    writeSession(TOKEN_KEY, null);
  }

  const isMock = Boolean(overviewData?.environment?.isMockEndowment);
  const failedWebhooksCount = overviewData?.stats?.webhooks.failed ?? 0;

  const navItems: Array<{ id: TabId; label: string }> = [
    { id: 'overview', label: t('tabOverview') },
    { id: 'fish', label: t('tabFish') },
    { id: 'donors', label: t('tabDonors') },
    { id: 'donations', label: t('tabDonations') },
    { id: 'webhooks', label: t('tabWebhooks') },
    { id: 'audit', label: t('tabAudit') },
  ];

  const activeTitle = navItems.find((item) => item.id === activeTab)?.label ?? t('tabOverview');

  const drawerTitle =
    drawer.kind === 'fish-edit'
      ? t('drawerFishEdit')
      : drawer.kind === 'fish-new'
        ? t('drawerFishNew')
        : drawer.kind === 'donor-detail'
          ? t('drawerDonorDetail')
          : drawer.kind === 'sync-nik'
            ? t('drawerSyncNik')
            : drawer.kind === 'webhook-detail'
              ? t('drawerWebhookDetail')
              : drawer.kind === 'audit-detail'
                ? t('drawerAuditDetail')
                : '';

  const syncTone = bannerError ? 'is-error' : autoRefresh ? 'is-live' : 'is-paused';
  const trimmedTokenLength = gateTokenInput.trim().length;

  if (!token) {
    return (
      <div className="gate-shell">
        <form className="gate-card" onSubmit={(e) => void handleSignIn(e)}>
          <div className="gate-header">
            <img src="/dashboard/icon.svg" alt="" className="brand-mark" width={44} height={44} />
            <h1>{t('gateTitle')}</h1>
            <p className="muted">{t('gateDesc')}</p>
          </div>
          <div className="field">
            <label htmlFor="gate-token">{t('adminTokenLabel')}</label>
            <div className="token-input-wrap">
              <input
                id="gate-token"
                type={showToken ? 'text' : 'password'}
                autoComplete="off"
                required
                minLength={32}
                placeholder="64-character token"
                value={gateTokenInput}
                disabled={signingIn}
                onChange={(e) => {
                  setGateTokenInput(e.target.value);
                  if (gateError) setGateError('');
                }}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={showToken ? t('hideToken') : t('showToken')}
                aria-pressed={showToken}
                onClick={() => setShowToken((v) => !v)}
              >
                {showToken ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            <p className="hint mono">
              {trimmedTokenLength} {t('tokenHint')}
            </p>
          </div>
          <div className="field">
            <label htmlFor="gate-actor">{t('operatorNameLabel')}</label>
            <input
              id="gate-actor"
              type="text"
              autoComplete="name"
              maxLength={32}
              placeholder="e.g. Caesar"
              value={gateActorInput}
              disabled={signingIn}
              onChange={(e) => setGateActorInput(e.target.value)}
            />
            <p className="hint">{t('operatorNameHint')}</p>
          </div>
          {gateError && (
            <p className="error" role="alert">
              {gateError}
            </p>
          )}
          <button type="submit" disabled={signingIn}>
            {signingIn ? t('verifying') : t('openDashboard')}
          </button>
          <div className="gate-top-actions">
            <div className="segmented" role="group" aria-label="Language">
              <button
                type="button"
                className="seg-btn"
                aria-pressed={lang === 'en'}
                onClick={() => setLang('en')}
              >
                EN
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={lang === 'id'}
                onClick={() => setLang('id')}
              >
                ID
              </button>
            </div>
            <button
              type="button"
              className="secondary small"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
              <span>{theme === 'dark' ? t('themeLight') : t('themeDark')}</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="shell">
      <a href="#main-content" className="skip-link">
        {t('skipToContent')}
      </a>

      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'is-open' : ''}`}
        aria-hidden="true"
        onClick={() => setSidebarOpen(false)}
      />

      <aside
        id="app-sidebar"
        className={`sidebar ${sidebarOpen ? 'is-open' : ''}`}
        aria-label="Sidebar"
      >
        <div className="sidebar-brand">
          <img src="/dashboard/icon.svg" alt="" className="brand-mark" width={34} height={34} />
          <div className="brand-meta">
            <div className="brand-title">{t('brandTitle')}</div>
            <div className="brand-sub">Aquarium Ops</div>
          </div>
          <button
            type="button"
            className="secondary small sidebar-close-btn"
            aria-label={t('closeNav')}
            onClick={() => setSidebarOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>

        {overviewData && (
          <div className={`env-pill ${isMock ? 'is-mock' : 'is-prod'}`}>
            <span
              className="dot"
              aria-hidden="true"
              style={{ background: isMock ? 'var(--amber-bright)' : 'var(--green-bright)' }}
            />
            <span>{isMock ? t('mockEnv') : t('prodEnv')}</span>
          </div>
        )}

        <nav className="sidebar-nav" aria-label="Dashboard sections">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className="nav-item"
              aria-current={activeTab === item.id ? 'page' : undefined}
              onClick={() => switchTab(item.id)}
            >
              <NavIcon tab={item.id} />
              <span>{item.label}</span>
              {item.id === 'webhooks' && failedWebhooksCount > 0 && (
                <span className="nav-badge">{failedWebhooksCount}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-prefs">
            <div className="segmented" role="group" aria-label="Language">
              <button
                type="button"
                className="seg-btn"
                aria-pressed={lang === 'en'}
                onClick={() => setLang('en')}
              >
                EN
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={lang === 'id'}
                onClick={() => setLang('id')}
              >
                ID
              </button>
            </div>
            <button
              type="button"
              className="secondary small"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
              <span>{theme === 'dark' ? t('themeLight') : t('themeDark')}</span>
            </button>
          </div>

          <a
            href="/docs/"
            target="_blank"
            rel="noopener noreferrer"
            className="button-link secondary small"
          >
            {t('apiDocs')} ↗
          </a>

          <div className="operator-card">
            <div className="operator-info">
              <div className="operator-name">{actor || t('adminSession')}</div>
              <div className="operator-role">{t('authenticated')}</div>
            </div>
            <button type="button" className="ghost small" onClick={handleSignOut}>
              {t('signOut')}
            </button>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="toolbar">
          <div className="toolbar-left">
            <button
              type="button"
              className="secondary small mobile-menu-btn"
              aria-label={t('menu')}
              aria-expanded={sidebarOpen}
              aria-controls="app-sidebar"
              onClick={() => setSidebarOpen(true)}
            >
              <MenuIcon />
              <span>{t('menu')}</span>
            </button>
            <h1 className="toolbar-title">{activeTitle}</h1>
          </div>

          <div className="toolbar-actions">
            <span className="sync-status" aria-live="polite">
              <span className={`sync-dot ${syncTone}`} aria-hidden="true" />
              <span className="sync-stamp">
                {overviewData
                  ? `${t('updated')} ${timeFormat.format(new Date(overviewData.generatedAt))}`
                  : t('loading')}
              </span>
            </span>
            {activeTab === 'overview' && (
              <IosSwitch checked={autoRefresh} label={t('autoRefresh')} onChange={setAutoRefresh} />
            )}
            <button
              type="button"
              className="secondary small"
              aria-busy={refreshing}
              onClick={() => {
                void loadStats();
                setRefreshSignal((s) => s + 1);
              }}
            >
              <RefreshIcon className={refreshing ? 'is-spinning' : undefined} />
              <span>{t('refresh')}</span>
            </button>
          </div>
        </header>

        <main id="main-content" className="content" tabIndex={-1}>
          {bannerError && (
            <div className="banner" role="alert">
              <span>{bannerError}</span>
              <button
                type="button"
                className="secondary small"
                onClick={() => {
                  void loadStats();
                  setRefreshSignal((s) => s + 1);
                }}
              >
                {t('retry')}
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewTab
              data={overviewData}
              exhibition={exhibition}
              t={t}
              onReloadExhibition={() => void loadExhibition()}
              onNavigate={handleNavigate}
              onOpenFish={(fishId) => void openFishEditor(fishId)}
            />
          )}

          {activeTab === 'fish' && (
            <FishTab
              client={client}
              catalog={catalog}
              filters={fishFilters}
              refreshSignal={refreshSignal}
              onChangeFilters={setFishFilters}
              onOpenFish={(fishId) => void openFishEditor(fishId)}
              onNewFish={() => void openFishCreator(null)}
              onToast={showToast}
            />
          )}

          {activeTab === 'donors' && (
            <DonorsTab
              client={client}
              catalog={catalog}
              filters={donorFilters}
              refreshSignal={refreshSignal}
              onChangeFilters={setDonorFilters}
              onOpenDonor={(donorId) => void openDonorDetail(donorId)}
              onSyncNik={() => setDrawer({ kind: 'sync-nik' })}
              onToast={showToast}
            />
          )}

          {activeTab === 'donations' && (
            <DonationsTab
              client={client}
              filters={donationFilters}
              refreshSignal={refreshSignal}
              onChangeFilters={setDonationFilters}
              onOpenDonor={(donorId) => void openDonorDetail(donorId)}
              onToast={showToast}
            />
          )}

          {activeTab === 'webhooks' && (
            <WebhooksTab
              client={client}
              filters={webhookFilters}
              refreshSignal={refreshSignal}
              onChangeFilters={setWebhookFilters}
              onOpenWebhook={(webhook) => setDrawer({ kind: 'webhook-detail', webhook })}
              onToast={showToast}
            />
          )}

          {activeTab === 'audit' && (
            <AuditTab
              client={client}
              refreshSignal={refreshSignal}
              onOpenFish={(fishId) => void openFishEditor(fishId)}
              onOpenDonor={(donorId) => void openDonorDetail(donorId)}
              onOpenAudit={(entry) => setDrawer({ kind: 'audit-detail', entry })}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      <Drawer
        open={drawer.kind !== 'none'}
        title={drawerTitle}
        closeLabel={t('close')}
        onClose={() => setDrawer({ kind: 'none' })}
      >
        {drawer.kind === 'fish-edit' && catalog && (
          <FishEditorDrawer
            client={client}
            catalog={catalog}
            fishId={drawer.fishId}
            onSaved={() => {
              setRefreshSignal((s) => s + 1);
              void loadStats();
            }}
            onOpenDonor={(donorId) => void openDonorDetail(donorId)}
            onToast={showToast}
          />
        )}
        {drawer.kind === 'fish-new' && catalog && (
          <FishCreatorDrawer
            client={client}
            catalog={catalog}
            presetDonor={drawer.presetDonor}
            onCreated={(newFishId) => {
              setRefreshSignal((s) => s + 1);
              void loadStats();
              setDrawer({ kind: 'fish-edit', fishId: newFishId });
            }}
            onToast={showToast}
          />
        )}
        {drawer.kind === 'donor-detail' && catalog && (
          <DonorDetailDrawer
            client={client}
            catalog={catalog}
            donorId={drawer.donorId}
            onSaved={() => {
              setRefreshSignal((s) => s + 1);
              void loadStats();
            }}
            onOpenFish={(fishId) => void openFishEditor(fishId)}
            onAddFish={(donor) => void openFishCreator(donor)}
            onToast={showToast}
          />
        )}
        {drawer.kind === 'sync-nik' && (
          <SyncNikDrawer
            client={client}
            onSynced={(donorId) => {
              setRefreshSignal((s) => s + 1);
              void loadStats();
              void openDonorDetail(donorId);
            }}
            onToast={showToast}
          />
        )}
        {drawer.kind === 'webhook-detail' && (
          <WebhookDetailDrawer
            webhook={drawer.webhook}
            onSearchDonation={(donationRef) => {
              setDrawer({ kind: 'none' });
              handleNavigate('donations', { donations: { search: donationRef } });
            }}
            onToast={showToast}
          />
        )}
        {drawer.kind === 'audit-detail' && (
          <AuditDetailDrawer
            entry={drawer.entry}
            onOpenFish={(fishId) => void openFishEditor(fishId)}
            onOpenDonor={(donorId) => void openDonorDetail(donorId)}
            onToast={showToast}
          />
        )}
      </Drawer>

      {toastState && (
        <div
          className="toast"
          role={toastState.kind === 'critical' ? 'alert' : 'status'}
          aria-live={toastState.kind === 'critical' ? 'assertive' : 'polite'}
          onMouseEnter={pauseToastDismiss}
          onMouseLeave={scheduleToastDismiss}
          onFocus={pauseToastDismiss}
          onBlur={scheduleToastDismiss}
        >
          <span className={`toast-mark ${toastState.kind}`} aria-hidden="true" />
          <span>{toastState.message}</span>
          <button
            type="button"
            className="toast-close"
            aria-label={t('close')}
            onClick={() => setToastState(null)}
          >
            <CloseIcon />
          </button>
        </div>
      )}
    </div>
  );
}
