import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';

import { createAdminClient } from './api';
import teluAvatarUrl from './assets/telu-avatar.png';
import { LiquidGlassSurface, OceanBackdrop } from './components/LiquidGlass';
import { OverviewTab } from './components/OverviewTab';
import {
  ChevronDownIcon,
  CloseIcon,
  Drawer,
  DrawerSkeleton,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  IosSwitch,
  LockIcon,
  LogOutIcon,
  MoonIcon,
  NavIcon,
  RefreshIcon,
  SearchIcon,
  ShieldCheckIcon,
  SunIcon,
  TableSkeleton,
} from './components/UiPrimitives';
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
  StatsWindow,
  StreamStatus,
  TabId,
  Theme,
  WebhookFilters,
} from './types';

const FishTab = lazy(() => import('./components/FishTab').then((m) => ({ default: m.FishTab })));
const DonorsTab = lazy(() =>
  import('./components/DonorsTab').then((m) => ({ default: m.DonorsTab })),
);
const DonationsTab = lazy(() =>
  import('./components/DonationsTab').then((m) => ({ default: m.DonationsTab })),
);
const WebhooksTab = lazy(() =>
  import('./components/WebhooksTab').then((m) => ({ default: m.WebhooksTab })),
);
const AuditTab = lazy(() => import('./components/AuditTab').then((m) => ({ default: m.AuditTab })));
const FishEditorDrawer = lazy(() =>
  import('./components/FishDrawers').then((m) => ({ default: m.FishEditorDrawer })),
);
const FishCreatorDrawer = lazy(() =>
  import('./components/FishDrawers').then((m) => ({ default: m.FishCreatorDrawer })),
);
const DonorDetailDrawer = lazy(() =>
  import('./components/DonorDrawers').then((m) => ({ default: m.DonorDetailDrawer })),
);
const SyncNikDrawer = lazy(() =>
  import('./components/DonorDrawers').then((m) => ({ default: m.SyncNikDrawer })),
);
const WebhookDetailDrawer = lazy(() =>
  import('./components/WebhooksTab').then((m) => ({ default: m.WebhookDetailDrawer })),
);
const AuditDetailDrawer = lazy(() =>
  import('./components/AuditTab').then((m) => ({ default: m.AuditDetailDrawer })),
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })),
);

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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [activityWindow, setActivityWindow] = useState<StatsWindow>('24h');
  const [streamStatus, setStreamStatus] = useState<StreamStatus>('off');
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
  const loadStatsRef = useRef<(win?: StatsWindow) => Promise<void>>(async () => {});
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
    setAccountMenuOpen(false);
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

  const loadStats = useCallback(
    async (windowOverride?: StatsWindow) => {
      if (!tokenRef.current) return;
      const win = windowOverride ?? activityWindow;
      setRefreshing(true);
      try {
        const res = await fetch(`/api/v1/admin/stats?window=${win}`, {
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
    },
    [activityWindow, handleUnauthorized, loadExhibition],
  );
  loadStatsRef.current = loadStats;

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
    if (!token || !autoRefresh) {
      setStreamStatus('off');
      return;
    }
    return client.subscribeStream(() => {
      if (!document.hidden) {
        void loadStatsRef.current();
        setRefreshSignal((s) => s + 1);
      }
    }, setStreamStatus);
  }, [token, autoRefresh, client]);

  useEffect(() => {
    if (!token) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAccountMenuOpen(false);
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [token]);

  useEffect(() => {
    const onHash = () => setActiveTab(initialTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [accountMenuOpen]);

  const switchTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
    setAccountMenuOpen(false);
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
    const nextActor = gateActorInput.trim().slice(0, 48);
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
    setAccountMenuOpen(false);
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
        <OceanBackdrop />
        <form className="gate-card liquid-glass-surface" onSubmit={(e) => void handleSignIn(e)}>
          <div className="gate-header">
            <img
              src="/dashboard/icon.svg"
              alt=""
              className="brand-mark is-gate"
              width={48}
              height={48}
            />
            <span className="gate-pill">
              <ShieldCheckIcon />
              <span>Tel-U Endowment Ops</span>
            </span>
            <h1>{t('gateTitle')}</h1>
            <p className="muted">{t('gateDesc')}</p>
          </div>
          <div className="field">
            <label htmlFor="gate-token" className="label-with-icon">
              <LockIcon />
              <span>{t('adminTokenLabel')}</span>
            </label>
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
              maxLength={48}
              placeholder="e.g. Muhammad Caesar"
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
            <div className="segmented glass-segmented" role="group" aria-label="Language">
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

  const operatorLabel = actor || t('adminSession');

  return (
    <div className="shell">
      <OceanBackdrop />
      <a href="#main-content" className="skip-link">
        {t('skipToContent')}
      </a>

      <header className="topbar-dock">
        <div className="topbar-inner">
          <LiquidGlassSurface className="glass-capsule brand-island">
            <img src="/dashboard/icon.svg" alt="" className="brand-mark" width={28} height={28} />
            <div className="brand-meta">
              <div className="brand-title">{t('brandTitle')}</div>
              <div className="brand-sub">Aquarium Ops</div>
            </div>
            {overviewData && (
              <span
                className={`env-badge ${isMock ? 'is-mock' : 'is-prod'}`}
                title={isMock ? t('mockEnv') : t('prodEnv')}
              >
                <span className="dot" aria-hidden="true" />
                <span>{isMock ? 'Mock' : 'Prod'}</span>
              </span>
            )}
          </LiquidGlassSurface>

          <LiquidGlassSurface
            as="nav"
            className="glass-capsule nav-island"
            aria-label="Dashboard sections"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="glass-nav-item"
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
          </LiquidGlassSurface>

          <LiquidGlassSurface className="glass-capsule controls-island">
            <div className="segmented glass-segmented" role="group" aria-label="Language">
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
              className="glass-icon-btn"
              aria-label={`${t('quickOpenTitle')} (⌘K / Ctrl+K)`}
              title={`${t('quickOpenTitle')} (⌘K / Ctrl+K)`}
              onClick={() => setPaletteOpen(true)}
            >
              <SearchIcon />
            </button>

            <button
              type="button"
              className="glass-icon-btn"
              aria-label={theme === 'dark' ? t('themeLight') : t('themeDark')}
              title={theme === 'dark' ? t('themeLight') : t('themeDark')}
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>

            <div className="account-menu-wrap" ref={accountMenuRef}>
              <button
                type="button"
                className="operator-trigger"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                onClick={() => setAccountMenuOpen((open) => !open)}
              >
                <span className="operator-avatar" aria-hidden="true">
                  <img
                    src={teluAvatarUrl}
                    alt=""
                    className="operator-avatar-img"
                    width={20}
                    height={20}
                  />
                </span>
                <span className="operator-trigger-name">{operatorLabel}</span>
                <ChevronDownIcon
                  className={`operator-chevron ${accountMenuOpen ? 'is-open' : ''}`}
                />
              </button>

              {accountMenuOpen && (
                <div className="glass-popover" role="menu" aria-label="Account menu">
                  <div className="popover-header">
                    <span className="operator-avatar is-lg" aria-hidden="true">
                      <img
                        src={teluAvatarUrl}
                        alt=""
                        className="operator-avatar-img"
                        width={26}
                        height={26}
                      />
                    </span>
                    <div className="popover-identity">
                      <div className="popover-name">{operatorLabel}</div>
                      <div className="popover-role">
                        <ShieldCheckIcon className="popover-verified-icon" />
                        <span>{t('authenticated')}</span>
                      </div>
                    </div>
                  </div>

                  {overviewData && (
                    <div className={`env-pill popover-env ${isMock ? 'is-mock' : 'is-prod'}`}>
                      <span
                        className="dot"
                        aria-hidden="true"
                        style={{
                          background: isMock ? 'var(--amber-bright)' : 'var(--green-bright)',
                        }}
                      />
                      <span>{isMock ? t('mockEnv') : t('prodEnv')}</span>
                    </div>
                  )}

                  <div className="popover-mobile-lang">
                    <div className="segmented glass-segmented" role="group" aria-label="Language">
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
                  </div>

                  <div className="popover-sep" />

                  <a
                    href="/docs/"
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    className="popover-item"
                    onClick={() => setAccountMenuOpen(false)}
                  >
                    <span>{t('apiDocs')}</span>
                    <ExternalLinkIcon />
                  </a>

                  <button
                    type="button"
                    role="menuitem"
                    className="popover-item is-danger"
                    onClick={handleSignOut}
                  >
                    <span>{t('signOut')}</span>
                    <LogOutIcon />
                  </button>
                </div>
              )}
            </div>
          </LiquidGlassSurface>
        </div>
      </header>

      <main id="main-content" className="content" tabIndex={-1}>
        <div className="page-header">
          <div className="page-header-left">
            <div className="page-title-row">
              <span className="page-title-icon" aria-hidden="true">
                <NavIcon tab={activeTab} />
              </span>
              <h1 className="page-title">{activeTitle}</h1>
            </div>
            <p className="page-subtitle">{t('brandSub')}</p>
          </div>

          <div className="page-header-actions">
            <span className="sync-status glass-pill" aria-live="polite">
              <span className={`sync-dot ${syncTone}`} aria-hidden="true" />
              <span className="sync-stamp">
                {overviewData
                  ? `${streamStatus === 'live' ? `${t('liveStream')} · ` : ''}${t('updated')} ${timeFormat.format(new Date(overviewData.generatedAt))}`
                  : t('loading')}
              </span>
            </span>
            {activeTab === 'overview' && (
              <div className="glass-pill switch-pill">
                <IosSwitch
                  checked={autoRefresh}
                  label={t('autoRefresh')}
                  onChange={setAutoRefresh}
                />
              </div>
            )}
            <button
              type="button"
              className="secondary small refresh-pill"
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
        </div>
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
            lang={lang}
            activityWindow={activityWindow}
            onChangeWindow={(win) => {
              setActivityWindow(win);
              void loadStats(win);
            }}
            t={t}
            onReloadExhibition={() => void loadExhibition()}
            onNavigate={handleNavigate}
            onOpenFish={(fishId) => void openFishEditor(fishId)}
          />
        )}

        {activeTab !== 'overview' && (
          <Suspense
            fallback={
              <div className="card">
                <TableSkeleton columns={7} rows={6} />
              </div>
            }
          >
            {activeTab === 'fish' && (
              <FishTab
                client={client}
                catalog={catalog}
                filters={fishFilters}
                lang={lang}
                t={t}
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
                lang={lang}
                t={t}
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
                lang={lang}
                t={t}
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
                lang={lang}
                t={t}
                refreshSignal={refreshSignal}
                onChangeFilters={setWebhookFilters}
                onOpenWebhook={(webhook) => setDrawer({ kind: 'webhook-detail', webhook })}
                onToast={showToast}
              />
            )}

            {activeTab === 'audit' && (
              <AuditTab
                client={client}
                lang={lang}
                t={t}
                refreshSignal={refreshSignal}
                onOpenFish={(fishId) => void openFishEditor(fishId)}
                onOpenDonor={(donorId) => void openDonorDetail(donorId)}
                onOpenAudit={(entry) => setDrawer({ kind: 'audit-detail', entry })}
                onToast={showToast}
              />
            )}
          </Suspense>
        )}
      </main>

      <LiquidGlassSurface
        as="nav"
        className="mobile-bottom-dock glass-capsule"
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className="mobile-dock-item"
            aria-current={activeTab === item.id ? 'page' : undefined}
            onClick={() => switchTab(item.id)}
          >
            <span className="mobile-dock-icon">
              <NavIcon tab={item.id} />
              {item.id === 'webhooks' && failedWebhooksCount > 0 && (
                <span className="mobile-dock-badge">{failedWebhooksCount}</span>
              )}
            </span>
            <span className="mobile-dock-label">
              {item.id === 'audit' ? t('tabAuditShort') : item.label}
            </span>
          </button>
        ))}
      </LiquidGlassSurface>

      <Drawer
        open={drawer.kind !== 'none'}
        title={drawerTitle}
        closeLabel={t('close')}
        onClose={() => setDrawer({ kind: 'none' })}
      >
        <Suspense fallback={<DrawerSkeleton />}>
          {drawer.kind === 'fish-edit' && catalog && (
            <FishEditorDrawer
              client={client}
              catalog={catalog}
              fishId={drawer.fishId}
              lang={lang}
              t={t}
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
              t={t}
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
              lang={lang}
              t={t}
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
              t={t}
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
              t={t}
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
              t={t}
              onOpenFish={(fishId) => void openFishEditor(fishId)}
              onOpenDonor={(donorId) => void openDonorDetail(donorId)}
              onToast={showToast}
            />
          )}
        </Suspense>
      </Drawer>

      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={paletteOpen}
            client={client}
            theme={theme}
            t={t}
            onClose={() => setPaletteOpen(false)}
            onNavigate={(tab) => switchTab(tab)}
            onOpenFish={(fishId) => void openFishEditor(fishId)}
            onOpenDonor={(donorId) => void openDonorDetail(donorId)}
            onNewFish={() => void openFishCreator(null)}
            onSyncNik={() => setDrawer({ kind: 'sync-nik' })}
            onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            onToggleLang={() => setLang((prev) => (prev === 'en' ? 'id' : 'en'))}
            onRefresh={() => {
              void loadStats();
              setRefreshSignal((s) => s + 1);
            }}
            onExportCsv={(kind) => {
              void client
                .downloadCsv(kind)
                .then(() => showToast(t('exportDone')))
                .catch((err) =>
                  showToast(err instanceof Error ? err.message : 'Export failed', 'critical'),
                );
            }}
          />
        </Suspense>
      )}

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
