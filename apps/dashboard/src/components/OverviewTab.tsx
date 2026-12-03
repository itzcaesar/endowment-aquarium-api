import { useEffect, useRef, useState } from 'react';

import {
  TIER_LABELS,
  compactFormat,
  compactRupiah,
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
  TabId,
  WebhookFilters,
} from '../types';
import { FishGlyph, HealthIcon, TierTag } from './UiPrimitives';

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
  onTooltip,
}: {
  hourly: Array<{ hour: string; count: number }>;
  onTooltip: (tip: TooltipState | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(460);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    const update = () => {
      if (containerRef.current) setWidth(Math.max(containerRef.current.clientWidth, 280));
    };
    update();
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
  const tickEvery = width < 480 ? 12 : 6;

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
        value: `${numberFormat.format(point.count)} events`,
        label: `${timeFormat.format(start)} – ${timeFormat.format(end)}`,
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
              {i === hourly.length - 1 ? 'Now' : timeFormat.format(new Date(point.hour))}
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
          aria-label="Hover or use arrow keys to read hourly values"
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
            }
          }}
        />
      </svg>
    </div>
  );
}

export function OverviewTab({
  data,
  exhibition,
  t,
  onReloadExhibition,
  onNavigate,
  onOpenFish,
}: {
  data: DashboardStatsResponse | null;
  exhibition: BigAquariumResponse | null;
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
}) {
  const [showActivityTable, setShowActivityTable] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  if (!data) {
    return <p className="empty">Loading overview…</p>;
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
        { key: 'processed' as const, label: 'Processed', color: 'var(--green-bright)' },
        { key: 'duplicate' as const, label: 'Duplicate', color: 'var(--neutral)' },
        { key: 'received' as const, label: 'Pending', color: 'var(--amber-bright)' },
        { key: 'failed' as const, label: 'Failed', color: 'var(--red-bright)' },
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
          Database statistics are unavailable right now. Showing service health only.
        </p>
      )}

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
                Up {formatDuration(data.uptimeSeconds)} · Node {data.service.node}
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
                  ? ` · Err ${endowment.lastError.code} (${relativeTime(endowment.lastError.at)})`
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
                  display: compactRupiah(stats.totalDonationIdr || 0),
                  title: rupiahFormat.format(stats.totalDonationIdr || 0),
                  sub: `${numberFormat.format(stats.donations.confirmed)} confirmed`,
                  onClick: () => onNavigate('donations', { donations: { status: 'confirmed' } }),
                },
                {
                  label: t('kpiDonors'),
                  display: numberFormat.format(stats.donors.total),
                  title: numberFormat.format(stats.donors.total),
                  sub: `${numberFormat.format(stats.donors.nikSynced)} linked by NIK`,
                  onClick: () => onNavigate('donors'),
                },
                {
                  label: t('kpiNikSyncs'),
                  display: numberFormat.format(stats.donors.syncedLast24h),
                  title: numberFormat.format(stats.donors.syncedLast24h),
                  sub: 'Last 24 hours',
                  onClick: () =>
                    onNavigate('donors', { donors: { source: 'nik', sort: 'synced_desc' } }),
                },
                {
                  label: t('kpiActiveFish'),
                  display: numberFormat.format(
                    stats.fishByTier.reduce((sum, item) => sum + item.count, 0),
                  ),
                  title: 'Active fish',
                  sub: 'Across all aquariums',
                  onClick: () => onNavigate('fish', { fish: { status: 'active' } }),
                },
                {
                  label: t('kpiWebhooks'),
                  display: numberFormat.format(stats.webhooks.last24h),
                  title: numberFormat.format(stats.webhooks.last24h),
                  sub:
                    stats.webhooks.failed > 0
                      ? `${numberFormat.format(stats.webhooks.failed)} failed total`
                      : '0 failed deliveries',
                  onClick: () =>
                    onNavigate('webhooks', {
                      webhooks: { status: stats.webhooks.failed > 0 ? 'failed' : 'all' },
                    }),
                },
                {
                  label: t('kpiPoints'),
                  display:
                    stats.inventoryPoints >= 100_000
                      ? compactFormat.format(stats.inventoryPoints)
                      : numberFormat.format(stats.inventoryPoints),
                  title: numberFormat.format(stats.inventoryPoints),
                  sub: 'Donor wallets',
                  onClick: () => onNavigate('donors', { donors: { sort: 'points_desc' } }),
                },
              ].map((tile) => (
                <article
                  key={tile.label}
                  className="card kpi-card"
                  tabIndex={0}
                  role="button"
                  onClick={tile.onClick}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      tile.onClick();
                    }
                  }}
                >
                  <div className="kpi-top">
                    <span>{tile.label}</span>
                    <span className="kpi-chevron" aria-hidden="true">
                      ›
                    </span>
                  </div>
                  <div className="kpi-value" title={tile.title}>
                    {tile.display}
                  </div>
                  <div className="kpi-sub">{tile.sub}</div>
                </article>
              ))}
            </div>
          </section>

          <section className="grid two">
            <article className="card">
              <header className="card-head">
                <div>
                  <h3>{t('gameActivity')}</h3>
                  <p className="muted">{t('gameActivitySub')}</p>
                </div>
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => setShowActivityTable((v) => !v)}
                >
                  {showActivityTable ? t('hideTable') : t('showTable')}
                </button>
              </header>
              <ActivityChart hourly={stats.hourlyEvents} onTooltip={setTooltip} />
              {showActivityTable && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Hour starting</th>
                        <th scope="col" className="num">
                          Events
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...stats.hourlyEvents].reverse().map((p) => (
                        <tr key={p.hour}>
                          <td>{timeFormat.format(new Date(p.hour))}</td>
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
                  <h3>{t('activeFishByTier')}</h3>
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
                          <span className="dot" style={{ background: color }} />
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
        </>
      )}

      <section>
        <article className="card">
          <header className="card-head">
            <div>
              <h3>{t('bigAquariumTitle')}</h3>
              <p className="muted">
                {exhibition
                  ? `${exhibition.fish.length} featured fish · cursor #${exhibition.syncCursor} · refresh ${exhibition.refreshAfterSeconds}s`
                  : 'Loading exhibition feed…'}
              </p>
            </div>
            <button type="button" className="secondary small" onClick={onReloadExhibition}>
              {t('reloadPreview')}
            </button>
          </header>
          {exhibition && exhibition.fish.length === 0 ? (
            <p className="empty">No active fish in Big Aquarium.</p>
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
                      <FishGlyph colorCode={fish.appearance.colorCode} />
                      <span className="mono">{fish.speciesCode}</span>
                    </span>
                  </div>
                  <div className="exhibit-donor">{fish.donorDisplayName}</div>
                  <div className="exhibit-foot">
                    <span className="mono">{fish.appearance.accessoryCode}</span>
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
              <h3>{t('endowmentLookups')}</h3>
              <p className="muted">{t('endowmentLookupsSub')}</p>
            </div>
          </header>
          <div className="mini-stats">
            {[
              ['Lookups', numberFormat.format(lookupTotal)],
              ['Found', numberFormat.format(endowment.totals.ok)],
              ['Not found', numberFormat.format(endowment.totals.notFound)],
              ['Errors', numberFormat.format(endowment.totals.error)],
              ['Success rate', lookupSuccess],
            ].map(([label, val]) => (
              <div key={label}>
                <span className="muted">{label}</span>
                <strong>{val}</strong>
              </div>
            ))}
          </div>
          {endowment.recent.length === 0 ? (
            <p className="empty">No NIK logins recorded yet.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Result</th>
                    <th scope="col">Code</th>
                    <th scope="col" className="num">
                      Latency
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
                        ? 'Found'
                        : rec.outcome === 'not_found'
                          ? 'Not found'
                          : 'Error';
                    return (
                      <tr key={`${rec.at}-${idx}`}>
                        <td>{relativeTime(rec.at)}</td>
                        <td>
                          <span className={`pill-tag ${cls}`}>
                            <span className="dot" />
                            {label}
                          </span>
                        </td>
                        <td className="mono">{rec.code ?? '—'}</td>
                        <td className="num">{numberFormat.format(rec.latencyMs)} ms</td>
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
                <h3>{t('webhookPipeline')}</h3>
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
              <p className="empty">No webhooks received yet.</p>
            ) : (
              <div
                role="img"
                aria-label={webhookParts
                  .map((p) => `${p.label}: ${stats.webhooks[p.key]}`)
                  .join(', ')}
                style={{
                  display: 'flex',
                  gap: '3px',
                  height: '12px',
                  borderRadius: '999px',
                  overflow: 'hidden',
                  marginTop: '4px',
                }}
              >
                {webhookParts.map((part) => {
                  const count = stats.webhooks[part.key];
                  if (count === 0) return null;
                  return (
                    <div
                      key={part.key}
                      tabIndex={0}
                      role="button"
                      aria-label={`${part.label}: ${count}`}
                      style={{
                        flex: `${count} 0 0`,
                        minWidth: '4px',
                        background: part.color,
                        cursor: 'pointer',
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
                          label: `${part.label} · ${((count / webhookTotal) * 100).toFixed(1)}%`,
                        })
                      }
                      onPointerLeave={() => setTooltip(null)}
                    />
                  );
                })}
              </div>
            )}
            <ul className="legend">
              {webhookParts.map((part) => (
                <li
                  key={part.key}
                  className="clickable"
                  onClick={() => onNavigate('webhooks', { webhooks: { status: part.key } })}
                >
                  <span className="swatch" style={{ background: part.color }} />
                  <span>{part.label}</span>
                  <strong>{numberFormat.format(stats.webhooks[part.key])}</strong>
                </li>
              ))}
            </ul>
            <div
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}
            >
              <h4 className="sub-title" style={{ flex: 1 }}>
                {t('donationsRecorded')}
              </h4>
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
                ['Confirmed', numberFormat.format(stats.donations.confirmed)],
                ['Refunded', numberFormat.format(stats.donations.refunded)],
                [
                  'Refund rate',
                  stats.donations.confirmed + stats.donations.refunded === 0
                    ? '—'
                    : `${((stats.donations.refunded / (stats.donations.confirmed + stats.donations.refunded)) * 100).toFixed(1)}%`,
                ],
                ['Points balance', numberFormat.format(stats.inventoryPoints)],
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
                <h3>{t('recentGameEvents')}</h3>
                <p className="muted">{t('recentGameEventsSub')}</p>
              </div>
            </header>
            {stats.recentEvents.length === 0 ? (
              <p className="empty">No game events yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Event</th>
                      <th scope="col">Tier</th>
                      <th scope="col">Aquarium</th>
                      <th scope="col" className="num">
                        #
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recentEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td>
                          {relativeTime(ev.createdAt)} · {timeFormat.format(new Date(ev.createdAt))}
                        </td>
                        <td className="mono">{ev.eventType}</td>
                        <td>{ev.tierCode ? <TierTag code={ev.tierCode} /> : '—'}</td>
                        <td>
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
                        <td className="num">{ev.id}</td>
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
            left: `${Math.min(tooltip.x + 14, window.innerWidth - 180)}px`,
            top: `${Math.max(tooltip.y - 54, 8)}px`,
          }}
        >
          <strong>{tooltip.value}</strong>
          <span>{tooltip.label}</span>
        </div>
      )}
    </div>
  );
}
