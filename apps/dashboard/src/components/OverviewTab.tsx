import { useEffect, useRef, useState } from 'react';

import {
  TIER_LABELS,
  compactFormat,
  compactRupiah,
  dayFormat,
  formatDuration,
  numberFormat,
  relativeTime,
  rupiahFormat,
  timeFormat,
} from '../i18n';
import type {
  BigAquariumResponse,
  DashboardStatsResponse,
  DonationFilters,
  DonorFilters,
  FishFilters,
  HealthStatus,
  Lang,
  StatsWindow,
  TabId,
  WebhookFilters,
} from '../types';
import {
  ActivityIcon,
  AppleEmoji,
  BoltIcon,
  ClockIcon,
  ColorDot,
  HealthIcon,
  LayersIcon,
  NavIcon,
  OverviewSkeleton,
  RefreshIcon,
  ServerIcon,
  SparkleIcon,
  SyncIcon,
  TierTag,
  WalletIcon,
  accessoryEmojiCode,
  speciesEmojiCode,
  tierEmojiCode,
} from './UiPrimitives';

interface TooltipState {
  x: number;
  y: number;
  value: string;
  label: string;
}

const TIER_COLORS: Record<string, string> = {
  COMMON: '#38BDF8',
  RARE: '#007AFF',
  EPIC: '#5856D6',
  LEGENDARY: '#FF9F0A',
};

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * magnitude >= value) return step * magnitude;
  }
  return 10 * magnitude;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${points[0]!.x},${points[0]!.y}`;
  let d = `M${points[0]!.x},${points[0]!.y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    const cx = (p0.x + p1.x) / 2;
    d += ` C${cx},${p0.y} ${cx},${p1.y} ${p1.x},${p1.y}`;
  }
  return d;
}

function ActivityChart({
  hourly,
  windowKind,
  t,
  onTooltip,
}: {
  hourly: Array<{ hour: string; count: number }>;
  windowKind: StatsWindow;
  t: (key: string) => string;
  onTooltip: (tip: TooltipState | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(460);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setWidth(Math.max(el.clientWidth, 280));
    };
    update();
    if (typeof window.ResizeObserver === 'function') {
      const observer = new window.ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  if (hourly.length === 0) return null;

  const height = 216;
  const margin = { top: 16, right: 38, bottom: 26, left: 36 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;
  const max = niceMax(Math.max(...hourly.map((p) => p.count), 0));
  const x = (i: number) =>
    margin.left + (hourly.length > 1 ? (i / (hourly.length - 1)) * innerWidth : innerWidth / 2);
  const y = (v: number) => margin.top + innerHeight - (v / max) * innerHeight;
  const pts = hourly.map((p, i) => ({ x: x(i), y: y(p.count) }));
  const linePath = buildSmoothPath(pts);
  const areaPath = `${linePath} L${pts[pts.length - 1]!.x},${y(0)} L${pts[0]!.x},${y(0)} Z`;
  const last = hourly[hourly.length - 1]!;
  const isDaily = windowKind !== '24h';
  const tickEvery =
    windowKind === '7d'
      ? width < 420
        ? 2
        : 1
      : windowKind === '30d'
        ? width < 480
          ? 10
          : 5
        : width < 480
          ? 12
          : 6;

  function formatPointTick(iso: string, isLast: boolean) {
    if (isLast) return t('nowLabel');
    return isDaily ? dayFormat.format(new Date(iso)) : timeFormat.format(new Date(iso));
  }

  function showAt(index: number, clientX?: number, clientY?: number) {
    const clamped = Math.max(0, Math.min(hourly.length - 1, index));
    setActiveIndex(clamped);
    const point = hourly[clamped]!;
    const start = new Date(point.hour);
    const end = new Date(start.getTime() + 3_600_000);
    let tx = clientX;
    let ty = clientY;
    if (tx === undefined || ty === undefined) {
      const box = svgRef.current?.getBoundingClientRect();
      if (box) {
        const scale = box.width / width;
        tx = box.left + x(clamped) * scale;
        ty = box.top + y(point.count) * scale;
      }
    }
    if (tx !== undefined && ty !== undefined) {
      onTooltip({
        x: tx,
        y: ty,
        value: `${numberFormat.format(point.count)} ${t('eventsLabel').toLowerCase()}`,
        label: isDaily
          ? dayFormat.format(start)
          : `${timeFormat.format(start)} – ${timeFormat.format(end)}`,
      });
    }
  }

  return (
    <div ref={containerRef} className="chart">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        height={height}
        role="img"
        aria-roledescription="chart"
        aria-label={`Game events per hour over the last 24 hours, peak ${Math.max(...hourly.map((p) => p.count))}`}
      >
        <defs>
          <linearGradient id="apple-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3, 4].map((step) => {
          const val = (max / 4) * step;
          const yPos = y(val);
          return (
            <g key={step}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={yPos}
                y2={yPos}
                className={step === 0 ? 'baseline' : 'gridline'}
              />
              <text x={margin.left - 8} y={yPos + 4} textAnchor="end" className="axis-text">
                {compactFormat.format(val)}
              </text>
            </g>
          );
        })}

        {hourly.map((point, i) => {
          if (i % tickEvery !== 0 && i !== hourly.length - 1) return null;
          return (
            <text
              key={point.hour}
              x={x(i)}
              y={height - 6}
              textAnchor={i === hourly.length - 1 ? 'end' : 'middle'}
              className="axis-text"
            >
              {formatPointTick(point.hour, i === hourly.length - 1)}
            </text>
          );
        })}

        <path d={areaPath} fill="url(#apple-area-grad)" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.25}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        <circle
          cx={x(hourly.length - 1)}
          cy={y(last.count)}
          r={4}
          fill="var(--accent)"
          stroke="var(--bg-elevated)"
          strokeWidth={2}
        />
        <text x={x(hourly.length - 1) + 8} y={y(last.count) + 4} className="value-text">
          {numberFormat.format(last.count)}
        </text>

        {activeIndex !== null && hourly[activeIndex] && (
          <>
            <line
              x1={x(activeIndex)}
              x2={x(activeIndex)}
              y1={margin.top}
              y2={margin.top + innerHeight}
              className="baseline"
            />
            <circle
              cx={x(activeIndex)}
              cy={y(hourly[activeIndex].count)}
              r={9}
              fill="var(--accent-soft)"
            />
            <circle
              cx={x(activeIndex)}
              cy={y(hourly[activeIndex].count)}
              r={4.5}
              fill="var(--accent)"
              stroke="var(--bg-elevated)"
              strokeWidth={2}
            />
          </>
        )}

        <rect
          x={margin.left}
          y={margin.top}
          width={innerWidth}
          height={innerHeight}
          fill="transparent"
          tabIndex={0}
          aria-label="Hover or use Left, Right, Home, End keys to inspect hourly event counts"
          onPointerMove={(e) => {
            const box = svgRef.current?.getBoundingClientRect();
            if (!box) return;
            const localX = ((e.clientX - box.left) / box.width) * width;
            showAt(
              Math.round(((localX - margin.left) / innerWidth) * (hourly.length - 1)),
              e.clientX,
              e.clientY,
            );
          }}
          onPointerLeave={() => {
            setActiveIndex(null);
            onTooltip(null);
          }}
          onFocus={() => showAt(activeIndex ?? hourly.length - 1)}
          onBlur={() => {
            setActiveIndex(null);
            onTooltip(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              showAt((activeIndex ?? hourly.length - 1) - 1);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              showAt((activeIndex ?? hourly.length - 1) + 1);
            } else if (e.key === 'Home') {
              e.preventDefault();
              showAt(0);
            } else if (e.key === 'End') {
              e.preventDefault();
              showAt(hourly.length - 1);
            }
          }}
        />
      </svg>
    </div>
  );
}

const GOAL_STORAGE_KEY = 'aquarium-endowment-goal';
const DEFAULT_GOAL_IDR = 500_000_000;

function readGoal(): number {
  try {
    const raw = localStorage.getItem(GOAL_STORAGE_KEY);
    const parsed = raw ? Number(raw) : DEFAULT_GOAL_IDR;
    return Number.isFinite(parsed) && parsed >= 1_000_000 ? parsed : DEFAULT_GOAL_IDR;
  } catch {
    return DEFAULT_GOAL_IDR;
  }
}

export function OverviewTab({
  data,
  exhibition,
  lang,
  activityWindow,
  onChangeWindow,
  t,
  onReloadExhibition,
  onNavigate,
  onOpenFish,
  onOpenDonor,
  onFeedAllHungry,
  feedingHungry,
}: {
  data: DashboardStatsResponse | null;
  exhibition: BigAquariumResponse | null;
  lang: Lang;
  activityWindow: StatsWindow;
  onChangeWindow: (window: StatsWindow) => void;
  t: (key: string) => string;
  onReloadExhibition: () => void;
  onNavigate: (
    tab: TabId,
    opts?: {
      fish?: Partial<FishFilters>;
      donors?: Partial<DonorFilters>;
      donations?: Partial<DonationFilters>;
      webhooks?: Partial<WebhookFilters>;
    },
  ) => void;
  onOpenFish: (fishId: string) => void;
  onOpenDonor?: (donorId: string) => void;
  onFeedAllHungry?: () => Promise<void>;
  feedingHungry?: boolean;
}) {
  const [showActivityTable, setShowActivityTable] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [goalTarget, setGoalTarget] = useState<number>(() => readGoal());
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(() => String(readGoal()));
  const [leaderboardMode, setLeaderboardMode] = useState<'donations' | 'points'>('donations');

  if (!data) {
    return <OverviewSkeleton />;
  }

  const statusLabel = (s: HealthStatus) =>
    s === 'good'
      ? t('healthy')
      : s === 'warning'
        ? t('degraded')
        : s === 'critical'
          ? t('failing')
          : t('noTraffic');

  const endowment = data.endowment;
  const stats = data.stats;
  const lookupTotal = endowment.totals.ok + endowment.totals.notFound + endowment.totals.error;
  const lookupSuccess =
    lookupTotal === 0
      ? '—'
      : `${(((endowment.totals.ok + endowment.totals.notFound) / lookupTotal) * 100).toFixed(1)}%`;

  const webhookParts = stats
    ? [
        { key: 'processed' as const, label: t('processed'), color: 'var(--green-bright)' },
        { key: 'duplicate' as const, label: t('duplicate'), color: 'var(--neutral)' },
        { key: 'received' as const, label: t('pending'), color: 'var(--amber-bright)' },
        { key: 'failed' as const, label: t('failed'), color: 'var(--red-bright)' },
      ]
    : [];
  const webhookTotal = stats
    ? webhookParts.reduce((sum, part) => sum + stats.webhooks[part.key], 0)
    : 0;

  const activeFishTotal = stats
    ? Math.max(
        stats.fishByTier.reduce((sum, item) => sum + item.count, 0),
        1,
      )
    : 1;

  return (
    <div>
      {!stats && (
        <p className="banner" role="alert">
          {t('statsUnavailable')}
        </p>
      )}

      <div className="quick-filters" role="region" aria-label={t('quickFiltersLabel')}>
        <span className="quick-filters-label">{t('quickFiltersLabel')}:</span>
        <button
          type="button"
          className={`quick-chip ${stats?.webhooks.failed ? 'is-critical' : ''}`}
          onClick={() => onNavigate('webhooks', { webhooks: { status: 'failed' } })}
        >
          <span>{t('quickFailedWebhooks')}</span>
          {stats && <strong>({stats.webhooks.failed})</strong>}
        </button>
        <button
          type="button"
          className={`quick-chip ${stats?.hungryFishCount ? 'is-warning' : ''}`}
          onClick={() => onNavigate('fish', { fish: { mood: 'hungry', status: 'active' } })}
        >
          <span>{t('quickHungryFish')}</span>
          {stats?.hungryFishCount !== undefined && <strong>({stats.hungryFishCount})</strong>}
        </button>
        <button
          type="button"
          className="quick-chip"
          onClick={() => onNavigate('donors', { donors: { source: 'webhook' } })}
        >
          {t('quickUnlinkedNik')}
        </button>
        <button
          type="button"
          className="quick-chip"
          onClick={() => onNavigate('fish', { fish: { tier: 'LEGENDARY', status: 'active' } })}
        >
          {t('quickLegendary')}
        </button>
        <button
          type="button"
          className="quick-chip"
          onClick={() => onNavigate('donations', { donations: { status: 'refunded' } })}
        >
          {t('quickRefunded')}
        </button>
      </div>

      <section aria-labelledby="health-title">
        <h2 id="health-title" className="section-label">
          {t('serviceHealth')}
        </h2>
        <div className="grid health">
          <article className="card health-card">
            <div className="health-icon-well is-good">
              <HealthIcon status="good" />
            </div>
            <div className="health-meta">
              <span className="health-title">Game API</span>
              <span className="health-status">{statusLabel('good')}</span>
              <span className="health-detail">
                Up {formatDuration(data.uptimeSeconds, lang)} · Node {data.service.node}
              </span>
            </div>
          </article>

          <article className="card health-card">
            <div className={`health-icon-well is-${data.database.status}`}>
              <HealthIcon status={data.database.status} />
            </div>
            <div className="health-meta">
              <span className="health-title">PostgreSQL</span>
              <span className="health-status">{statusLabel(data.database.status)}</span>
              <span className="health-detail">
                {data.database.status === 'good'
                  ? `Query latency ${data.database.queryMs} ms`
                  : 'Stats query failed'}
              </span>
            </div>
          </article>

          <article className="card health-card">
            <div className={`health-icon-well is-${endowment.status}`}>
              <HealthIcon status={endowment.status} />
            </div>
            <div className="health-meta">
              <span className="health-title">Endowment · {endowment.host}</span>
              <span className="health-status">{statusLabel(endowment.status)}</span>
              <span className="health-detail">
                {endowment.p50Ms === null
                  ? 'No latency samples yet'
                  : `p50 ${endowment.p50Ms} ms · p95 ${endowment.p95Ms} ms`}
                {endowment.lastError
                  ? ` · Err ${endowment.lastError.code} (${relativeTime(endowment.lastError.at, lang)})`
                  : ''}
              </span>
            </div>
          </article>
        </div>
      </section>

      {stats && (
        <>
          <section aria-labelledby="kpi-title">
            <h2 id="kpi-title" className="section-label">
              {t('atAGlance')}
            </h2>
            <div className="grid kpis">
              {[
                {
                  label: t('kpiEndowment'),
                  tone: 'is-green',
                  icon: <WalletIcon />,
                  display: compactRupiah(stats.totalDonationIdr || 0),
                  title: rupiahFormat.format(stats.totalDonationIdr || 0),
                  sub: `${numberFormat.format(stats.donations.confirmed)} ${t('confirmed')}`,
                  onClick: () => onNavigate('donations', { donations: { status: 'confirmed' } }),
                },
                {
                  label: t('kpiDonors'),
                  tone: 'is-blue',
                  icon: <NavIcon tab="donors" />,
                  display: numberFormat.format(stats.donors.total),
                  title: numberFormat.format(stats.donors.total),
                  sub: `${numberFormat.format(stats.donors.nikSynced)} ${t('linkedByNik')}`,
                  onClick: () => onNavigate('donors'),
                },
                {
                  label: t('kpiNikSyncs'),
                  tone: 'is-sky',
                  icon: <SyncIcon />,
                  display: numberFormat.format(stats.donors.syncedLast24h),
                  title: numberFormat.format(stats.donors.syncedLast24h),
                  sub: t('last24h'),
                  onClick: () =>
                    onNavigate('donors', { donors: { source: 'nik', sort: 'synced_desc' } }),
                },
                {
                  label: t('kpiActiveFish'),
                  tone: 'is-indigo',
                  icon: <NavIcon tab="fish" />,
                  display: numberFormat.format(
                    stats.fishByTier.reduce((sum, item) => sum + item.count, 0),
                  ),
                  title: t('kpiActiveFish'),
                  sub: t('acrossAquariums'),
                  onClick: () => onNavigate('fish', { fish: { status: 'active' } }),
                },
                {
                  label: t('kpiWebhooks'),
                  tone: stats.webhooks.failed > 0 ? 'is-amber' : 'is-blue',
                  icon: <BoltIcon />,
                  display: numberFormat.format(stats.webhooks.last24h),
                  title: numberFormat.format(stats.webhooks.last24h),
                  sub:
                    stats.webhooks.failed > 0
                      ? `${numberFormat.format(stats.webhooks.failed)} ${t('failedTotal')}`
                      : t('zeroFailed'),
                  onClick: () =>
                    onNavigate('webhooks', {
                      webhooks: { status: stats.webhooks.failed > 0 ? 'failed' : 'all' },
                    }),
                },
                {
                  label: t('kpiPoints'),
                  tone: 'is-purple',
                  icon: <SparkleIcon />,
                  display:
                    stats.inventoryPoints >= 100_000
                      ? compactFormat.format(stats.inventoryPoints)
                      : numberFormat.format(stats.inventoryPoints),
                  title: numberFormat.format(stats.inventoryPoints),
                  sub: t('donorWallets'),
                  onClick: () => onNavigate('donors', { donors: { sort: 'points_desc' } }),
                },
              ].map((tile) => (
                <button
                  key={tile.label}
                  type="button"
                  className="card kpi-card"
                  onClick={tile.onClick}
                >
                  <div className="kpi-top">
                    <span className="kpi-label-group">
                      <span className={`kpi-icon-well ${tile.tone}`} aria-hidden="true">
                        {tile.icon}
                      </span>
                      <span>{tile.label}</span>
                    </span>
                    <span className="kpi-chevron" aria-hidden="true">
                      ›
                    </span>
                  </div>
                  <div className="kpi-value" title={tile.title}>
                    {tile.display}
                  </div>
                  <div className="kpi-sub">{tile.sub}</div>
                </button>
              ))}
            </div>
          </section>

          {(stats.hungryFishCount ?? 0) > 0 && (
            <div className="hungry-alert" role="status">
              <div className="hungry-alert-copy">
                <AppleEmoji code={'\u{1F41F}'} size={18} />
                <span>
                  <strong>{numberFormat.format(stats.hungryFishCount ?? 0)}</strong>{' '}
                  {t('hungryAlertTitle')}
                </span>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => onNavigate('fish', { fish: { mood: 'hungry', status: 'active' } })}
                >
                  {t('hungryAlertAction')}
                </button>
                {onFeedAllHungry && (
                  <button
                    type="button"
                    className="small"
                    disabled={feedingHungry}
                    onClick={() => void onFeedAllHungry()}
                  >
                    {feedingHungry ? t('drawerSaving') : t('hungryFeedAll')}
                  </button>
                )}
              </div>
            </div>
          )}

          <section className="grid two">
            <article className="card">
              <header className="card-head">
                <div>
                  <h3 className="card-title-row">
                    <ActivityIcon className="card-title-icon" />
                    <span>{t('gameActivity')}</span>
                  </h3>
                  <p className="muted">
                    {activityWindow === '24h'
                      ? t('gameActivitySub24h')
                      : activityWindow === '7d'
                        ? t('gameActivitySub7d')
                        : t('gameActivitySub30d')}
                  </p>
                </div>
                <div className="actions">
                  <div className="segmented" role="group" aria-label={t('gameActivity')}>
                    {(['24h', '7d', '30d'] as const).map((win) => (
                      <button
                        key={win}
                        type="button"
                        className="seg-btn"
                        aria-pressed={activityWindow === win}
                        onClick={() => onChangeWindow(win)}
                      >
                        {win === '24h'
                          ? t('window24h')
                          : win === '7d'
                            ? t('window7d')
                            : t('window30d')}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="secondary small"
                    aria-expanded={showActivityTable}
                    onClick={() => setShowActivityTable((v) => !v)}
                  >
                    {showActivityTable ? t('hideTable') : t('showTable')}
                  </button>
                </div>
              </header>
              <ActivityChart
                hourly={stats.hourlyEvents}
                windowKind={activityWindow}
                t={t}
                onTooltip={setTooltip}
              />
              {showActivityTable && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">
                          {activityWindow === '24h' ? t('hourStarting') : t('dayLabel')}
                        </th>
                        <th scope="col" className="num">
                          {t('eventsLabel')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...stats.hourlyEvents].reverse().map((p) => (
                        <tr key={p.hour}>
                          <td>
                            {activityWindow === '24h'
                              ? timeFormat.format(new Date(p.hour))
                              : dayFormat.format(new Date(p.hour))}
                          </td>
                          <td className="num">{numberFormat.format(p.count)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>

            <article className="card">
              <header className="card-head">
                <div>
                  <h3 className="card-title-row">
                    <LayersIcon className="card-title-icon" />
                    <span>{t('activeFishByTier')}</span>
                  </h3>
                  <p className="muted">{t('activeFishByTierSub')}</p>
                </div>
              </header>
              <div className="tier-list">
                {stats.fishByTier.map((tier) => {
                  const pct = Math.round((tier.count / activeFishTotal) * 100);
                  const color = TIER_COLORS[tier.tierCode] ?? 'var(--accent)';
                  return (
                    <button
                      key={tier.tierCode}
                      type="button"
                      className="tier-row"
                      onClick={() =>
                        onNavigate('fish', { fish: { tier: tier.tierCode, status: 'active' } })
                      }
                    >
                      <div className="tier-row-head">
                        <span className="tier-row-name">
                          <AppleEmoji code={tierEmojiCode(tier.tierCode)} size={15} />
                          <span className="dot" aria-hidden="true" style={{ background: color }} />
                          <span>{TIER_LABELS[tier.tierCode] ?? tier.tierCode}</span>
                        </span>
                        <span className="tier-row-count">
                          {numberFormat.format(tier.count)} <span className="muted">({pct}%)</span>
                        </span>
                      </div>
                      <div className="tier-bar-track">
                        <div
                          className="tier-bar-fill"
                          style={{ width: `${pct}%`, background: color }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </article>
          </section>

          <section className="grid two">
            <article className="card">
              <header className="card-head">
                <div>
                  <h3 className="card-title-row">
                    <WalletIcon className="card-title-icon" />
                    <span>{t('endowmentGoalTitle')}</span>
                  </h3>
                  <p className="muted">{t('endowmentGoalSub')}</p>
                </div>
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => {
                    setGoalInput(String(goalTarget));
                    setEditingGoal((v) => !v);
                  }}
                >
                  {t('editGoal')}
                </button>
              </header>
              {(() => {
                const current = stats.totalDonationIdr || 0;
                const pct = Math.min(100, Math.round((current / goalTarget) * 1000) / 10);
                const remaining = Math.max(0, goalTarget - current);
                return (
                  <>
                    <div className="goal-stats-row">
                      <span className="goal-figure">{rupiahFormat.format(current)}</span>
                      <span className="goal-target">
                        / {rupiahFormat.format(goalTarget)} ({pct}%)
                      </span>
                    </div>
                    <div
                      className="goal-track"
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div className="goal-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mini-stats">
                      <div>
                        <span className="muted">{t('goalRemaining')}</span>
                        <strong>
                          {remaining === 0 ? t('goalReached') : compactRupiah(remaining)}
                        </strong>
                      </div>
                      <div>
                        <span className="muted">{t('confirmed')}</span>
                        <strong>{numberFormat.format(stats.donations.confirmed)}</strong>
                      </div>
                    </div>
                    {editingGoal && (
                      <form
                        className="goal-edit-row"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const next = Number(goalInput);
                          if (Number.isFinite(next) && next >= 1_000_000) {
                            setGoalTarget(next);
                            try {
                              localStorage.setItem(GOAL_STORAGE_KEY, String(next));
                            } catch {
                              /* ignore */
                            }
                            setEditingGoal(false);
                          }
                        }}
                      >
                        <input
                          type="number"
                          min={1000000}
                          step={1000000}
                          aria-label={t('endowmentGoalTitle')}
                          value={goalInput}
                          onChange={(e) => setGoalInput(e.target.value)}
                        />
                        <button type="submit" className="small">
                          {t('saveGoal')}
                        </button>
                      </form>
                    )}
                  </>
                );
              })()}
            </article>

            <article className="card">
              <header className="card-head">
                <div>
                  <h3 className="card-title-row">
                    <SparkleIcon className="card-title-icon" />
                    <span>{t('leaderboardTitle')}</span>
                  </h3>
                  <p className="muted">{t('leaderboardSub')}</p>
                </div>
                <div className="segmented" role="group" aria-label={t('leaderboardTitle')}>
                  <button
                    type="button"
                    className="seg-btn"
                    aria-pressed={leaderboardMode === 'donations'}
                    onClick={() => setLeaderboardMode('donations')}
                  >
                    {t('leaderboardByDonation')}
                  </button>
                  <button
                    type="button"
                    className="seg-btn"
                    aria-pressed={leaderboardMode === 'points'}
                    onClick={() => setLeaderboardMode('points')}
                  >
                    {t('leaderboardByPoints')}
                  </button>
                </div>
              </header>
              {leaderboardMode === 'donations' ? (
                <ul className="leaderboard-list">
                  {(stats.topDonors ?? []).slice(0, 6).map((donor, idx) => (
                    <li key={donor.id}>
                      <button
                        type="button"
                        className="leaderboard-row"
                        onClick={() => onOpenDonor?.(donor.id)}
                      >
                        <span className="leaderboard-left">
                          <span className="leaderboard-rank">{idx + 1}</span>
                          <span className="leaderboard-name">
                            {donor.name ?? t('anonymousDonor')}
                          </span>
                          <TierTag code={donor.tierCode} />
                        </span>
                        <span className="leaderboard-right">
                          <strong>{compactRupiah(donor.totalDonation)}</strong>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="leaderboard-list">
                  {(stats.topPointEarners ?? []).slice(0, 6).map((donor, idx) => (
                    <li key={donor.id}>
                      <button
                        type="button"
                        className="leaderboard-row"
                        onClick={() => onOpenDonor?.(donor.id)}
                      >
                        <span className="leaderboard-left">
                          <span className="leaderboard-rank">{idx + 1}</span>
                          <span className="leaderboard-name">
                            {donor.name ?? t('anonymousDonor')}
                          </span>
                          <TierTag code={donor.tierCode} />
                        </span>
                        <span className="leaderboard-right">
                          <strong>{numberFormat.format(donor.points)} pts</strong>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </section>
        </>
      )}

      <section>
        <article className="card">
          <header className="card-head">
            <div>
              <h3 className="card-title-row">
                <AppleEmoji code={'\u2728'} size={17} />
                <span>{t('bigAquariumTitle')}</span>
              </h3>
              <p className="muted">
                {exhibition
                  ? `${exhibition.fish.length} ${t('featuredFish')} · cursor #${exhibition.syncCursor} · refresh ${exhibition.refreshAfterSeconds}s`
                  : t('loadingExhibition')}
              </p>
            </div>
            <button type="button" className="secondary small" onClick={onReloadExhibition}>
              <RefreshIcon />
              <span>{t('reloadPreview')}</span>
            </button>
          </header>
          {exhibition && exhibition.fish.length === 0 ? (
            <p className="empty">{t('noActiveBigAquarium')}</p>
          ) : (
            <div className="exhibition-grid">
              {(exhibition?.fish ?? []).map((fish) => (
                <button
                  key={fish.id}
                  type="button"
                  className="exhibit-card"
                  onClick={() => onOpenFish(fish.id)}
                >
                  <div className="exhibit-head">
                    <TierTag code={fish.tierCode} />
                    <span className="exhibit-fish-badge">
                      <AppleEmoji code={speciesEmojiCode(fish.speciesCode)} size={18} />
                      <ColorDot colorCode={fish.appearance.colorCode} />
                      <span className="mono">{fish.speciesCode}</span>
                    </span>
                  </div>
                  <div className="exhibit-donor">{fish.donorDisplayName}</div>
                  <div className="exhibit-foot">
                    <span className="mono pill">
                      {accessoryEmojiCode(fish.appearance.accessoryCode) && (
                        <AppleEmoji
                          code={accessoryEmojiCode(fish.appearance.accessoryCode)!}
                          size={15}
                        />
                      )}
                      <span>{fish.appearance.accessoryCode}</span>
                    </span>
                    <span className="mono">{fish.id.slice(0, 8)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="grid two">
        <article className="card">
          <header className="card-head">
            <div>
              <h3 className="card-title-row">
                <ServerIcon className="card-title-icon" />
                <span>{t('endowmentLookups')}</span>
              </h3>
              <p className="muted">{t('endowmentLookupsSub')}</p>
            </div>
          </header>
          <div className="mini-stats">
            {[
              [t('lookups'), numberFormat.format(lookupTotal)],
              [t('found'), numberFormat.format(endowment.totals.ok)],
              [t('notFound'), numberFormat.format(endowment.totals.notFound)],
              [t('errors'), numberFormat.format(endowment.totals.error)],
              [t('successRate'), lookupSuccess],
            ].map(([label, val]) => (
              <div key={label}>
                <span className="muted">{label}</span>
                <strong>{val}</strong>
              </div>
            ))}
          </div>
          {endowment.recent.length === 0 ? (
            <p className="empty">{t('noLookupsYet')}</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t('colWhen')}</th>
                    <th scope="col">{t('colResult')}</th>
                    <th scope="col">{t('colCode')}</th>
                    <th scope="col" className="num">
                      {t('colLatency')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {endowment.recent.slice(0, 8).map((rec, idx) => {
                    const cls =
                      rec.outcome === 'ok'
                        ? 'is-good'
                        : rec.outcome === 'not_found'
                          ? 'is-muted'
                          : 'is-critical';
                    const label =
                      rec.outcome === 'ok'
                        ? t('found')
                        : rec.outcome === 'not_found'
                          ? t('notFound')
                          : t('errors');
                    return (
                      <tr key={`${rec.at}-${idx}`}>
                        <td data-label={t('colWhen')}>{relativeTime(rec.at, lang)}</td>
                        <td data-label={t('colResult')}>
                          <span className={`pill-tag ${cls}`}>
                            <span className="dot" aria-hidden="true" />
                            {label}
                          </span>
                        </td>
                        <td data-label={t('colCode')} className="mono">
                          {rec.code ?? '—'}
                        </td>
                        <td data-label={t('colLatency')} className="num">
                          {numberFormat.format(rec.latencyMs)} ms
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>

        {stats && (
          <article className="card">
            <header className="card-head">
              <div>
                <h3 className="card-title-row">
                  <BoltIcon className="card-title-icon" />
                  <span>{t('webhookPipeline')}</span>
                </h3>
                <p className="muted">{t('webhookPipelineSub')}</p>
              </div>
              <button
                type="button"
                className="secondary small"
                onClick={() => onNavigate('webhooks')}
              >
                {t('inspectAll')}
              </button>
            </header>
            {webhookTotal === 0 ? (
              <p className="empty">{t('noWebhooksYet')}</p>
            ) : (
              <div
                className="pipeline-bar"
                role="group"
                aria-label={webhookParts
                  .map((p) => `${p.label}: ${stats.webhooks[p.key]}`)
                  .join(', ')}
              >
                {webhookParts.map((part) => {
                  const count = stats.webhooks[part.key];
                  if (count === 0) return null;
                  const pct = ((count / webhookTotal) * 100).toFixed(1);
                  return (
                    <button
                      key={part.key}
                      type="button"
                      className="pipeline-seg"
                      aria-label={`${part.label}: ${numberFormat.format(count)} (${pct}%)`}
                      style={{
                        flex: `${count} 0 0`,
                        background: part.color,
                      }}
                      onClick={() => {
                        setTooltip(null);
                        onNavigate('webhooks', { webhooks: { status: part.key } });
                      }}
                      onPointerMove={(e) =>
                        setTooltip({
                          x: e.clientX,
                          y: e.clientY,
                          value: numberFormat.format(count),
                          label: `${part.label} · ${pct}%`,
                        })
                      }
                      onPointerLeave={() => setTooltip(null)}
                      onFocus={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setTooltip({
                          x: rect.left + rect.width / 2,
                          y: rect.top,
                          value: numberFormat.format(count),
                          label: `${part.label} · ${pct}%`,
                        });
                      }}
                      onBlur={() => setTooltip(null)}
                    />
                  );
                })}
              </div>
            )}
            <ul className="legend">
              {webhookParts.map((part) => (
                <li key={part.key}>
                  <button
                    type="button"
                    className="legend-btn"
                    onClick={() => onNavigate('webhooks', { webhooks: { status: part.key } })}
                  >
                    <span
                      className="swatch"
                      aria-hidden="true"
                      style={{ background: part.color }}
                    />
                    <span>{part.label}</span>
                    <strong>{numberFormat.format(stats.webhooks[part.key])}</strong>
                  </button>
                </li>
              ))}
            </ul>
            <div className="sub-head">
              <h4 className="sub-title">{t('donationsRecorded')}</h4>
              <button
                type="button"
                className="link"
                onClick={() => onNavigate('donations', { donations: { status: 'all' } })}
              >
                {t('inspectAll')}
              </button>
            </div>
            <div className="mini-stats">
              {[
                [t('confirmedLabel'), numberFormat.format(stats.donations.confirmed)],
                [t('refunded'), numberFormat.format(stats.donations.refunded)],
                [
                  t('refundRate'),
                  stats.donations.confirmed + stats.donations.refunded === 0
                    ? '—'
                    : `${((stats.donations.refunded / (stats.donations.confirmed + stats.donations.refunded)) * 100).toFixed(1)}%`,
                ],
                [t('kpiPoints'), numberFormat.format(stats.inventoryPoints)],
              ].map(([label, val]) => (
                <div key={label}>
                  <span className="muted">{label}</span>
                  <strong>{val}</strong>
                </div>
              ))}
            </div>
          </article>
        )}
      </section>

      {stats && (
        <section>
          <article className="card">
            <header className="card-head">
              <div>
                <h3 className="card-title-row">
                  <ClockIcon className="card-title-icon" />
                  <span>{t('recentGameEvents')}</span>
                </h3>
                <p className="muted">{t('recentGameEventsSub')}</p>
              </div>
            </header>
            {stats.recentEvents.length === 0 ? (
              <p className="empty">{t('noEventsYet')}</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('colWhen')}</th>
                      <th scope="col">{t('colEvent')}</th>
                      <th scope="col">{t('colTier')}</th>
                      <th scope="col">{t('colAquarium')}</th>
                      <th scope="col" className="num">
                        #
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recentEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td data-label={t('colWhen')}>
                          {relativeTime(ev.createdAt, lang)} ·{' '}
                          {timeFormat.format(new Date(ev.createdAt))}
                        </td>
                        <td data-label={t('colEvent')} className="mono">
                          {ev.eventType}
                        </td>
                        <td data-label={t('colTier')}>
                          {ev.tierCode ? <TierTag code={ev.tierCode} t={t} /> : '—'}
                        </td>
                        <td data-label={t('colAquarium')}>
                          <button
                            type="button"
                            className="link mono"
                            onClick={() =>
                              onNavigate('fish', {
                                fish: { search: ev.publicSlug, status: 'all' },
                              })
                            }
                          >
                            {ev.publicSlug}
                          </button>
                        </td>
                        <td data-label="#" className="num">
                          {ev.id}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </section>
      )}

      {tooltip && (
        <div
          className="tooltip"
          role="status"
          style={{
            left: `${Math.max(8, Math.min(tooltip.x + 14, window.innerWidth - 200))}px`,
            top: `${tooltip.y < 72 ? tooltip.y + 18 : tooltip.y - 54}px`,
          }}
        >
          <strong>{tooltip.value}</strong>
          <span>{tooltip.label}</span>
        </div>
      )}
    </div>
  );
}
