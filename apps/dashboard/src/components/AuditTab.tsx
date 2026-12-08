import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { dateTimeFormat, describeChanges, relativeTime } from '../i18n';
import type { AuditEntry, Lang, Paginated } from '../types';
import {
  ClockIcon,
  CopyButton,
  DownloadIcon,
  Pagination,
  SearchIcon,
  TableSkeleton,
  useSlashFocus,
} from './UiPrimitives';

export function AuditDetailDrawer({
  entry,
  t,
  onOpenFish,
  onOpenDonor,
  onToast,
}: {
  entry: AuditEntry;
  t?: (key: string) => string;
  onOpenFish: (fishId: string) => void;
  onOpenDonor: (donorId: string) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const changesJson = JSON.stringify(entry.changes ?? {}, null, 2);

  return (
    <div>
      <div className="summary">
        <span className="pill-tag is-muted mono">{entry.action}</span>
        <span className="muted mono">#{entry.id}</span>
      </div>

      <dl className="detail-grid">
        <div>
          <dt>Timestamp</dt>
          <dd>{dateTimeFormat.format(new Date(entry.createdAt))}</dd>
        </div>
        <div>
          <dt>{t?.('colActor') ?? 'Actor'}</dt>
          <dd className="mono">{entry.actorIp ?? '—'}</dd>
        </div>
        <div>
          <dt>{t?.('colTarget') ?? 'Target'}</dt>
          <dd className="mono">
            {entry.targetType}: {entry.targetId}
          </dd>
        </div>
        <div>
          <dt>{t?.('colReason') ?? 'Reason'}</dt>
          <dd>{entry.reason ?? '—'}</dd>
        </div>
      </dl>

      <div className="actions" style={{ marginBottom: '12px' }}>
        <CopyButton
          value={changesJson}
          label={t?.('drawerCopyChanges') ?? 'Copy changes JSON'}
          t={t}
          onCopied={(m) => onToast(m)}
        />
        {entry.targetType === 'fish' && (
          <button
            type="button"
            className="secondary small"
            onClick={() => onOpenFish(entry.targetId)}
          >
            {t?.('drawerOpenFish') ?? 'Open fish inspector'}
          </button>
        )}
        {(entry.targetType === 'donor' || entry.targetType === 'inventory') && (
          <button
            type="button"
            className="secondary small"
            onClick={() => onOpenDonor(entry.targetId)}
          >
            {t?.('drawerOpenDonorProfile') ?? 'Open donor profile'}
          </button>
        )}
      </div>

      <section className="section">
        <h3>{t?.('drawerRecordedDiff') ?? 'Recorded diff / payload'}</h3>
        <pre className="json-pre">{changesJson}</pre>
      </section>
    </div>
  );
}

export function AuditTab({
  client,
  lang,
  t,
  refreshSignal,
  onOpenFish,
  onOpenDonor,
  onOpenAudit,
  onToast,
}: {
  client: AdminClient;
  lang: Lang;
  t: (key: string) => string;
  refreshSignal: number;
  onOpenFish: (fishId: string) => void;
  onOpenDonor: (donorId: string) => void;
  onOpenAudit: (entry: AuditEntry) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [page, setPage] = useState(1);
  const [targetType, setTargetType] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<Paginated<AuditEntry> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const reqSeqRef = useRef(0);

  useSlashFocus(searchRef);

  useEffect(() => {
    const handle = setTimeout(() => {
      if (searchInput.trim() !== search) {
        setPage(1);
        setSearch(searchInput.trim());
      }
    }, 240);
    return () => clearTimeout(handle);
  }, [searchInput, search]);

  const fetchAudit = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await client.request<Paginated<AuditEntry>>(
        'GET',
        `/audit${buildQuery({ page, pageSize: 25, targetType, search })}`,
      );
      if (seq !== reqSeqRef.current) return;
      setData(res);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load audit log');
      }
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [client, page, targetType, search]);

  useEffect(() => {
    void fetchAudit();
  }, [fetchAudit, refreshSignal]);

  const activeFilterCount = (targetType !== '' ? 1 : 0) + (search !== '' ? 1 : 0);

  return (
    <div className="card">
      <header className="card-head">
        <div>
          <h3 className="card-title-row">
            <ClockIcon className="card-title-icon" />
            <span>{t('auditTitle')}</span>
          </h3>
          <p className="muted">{t('auditSub')}</p>
        </div>
        <button
          type="button"
          className="ghost small"
          disabled={exporting}
          onClick={async () => {
            setExporting(true);
            try {
              await client.downloadCsv('audit.csv');
              onToast(t('exportDone'));
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Export failed', 'critical');
            } finally {
              setExporting(false);
            }
          }}
        >
          <DownloadIcon />
          <span>{exporting ? t('exporting') : t('exportCsv')}</span>
        </button>
      </header>

      <div className="filters">
        <div className="search-field">
          <SearchIcon className="search-icon" />
          <input
            ref={searchRef}
            type="search"
            aria-label={t('auditTitle')}
            placeholder={t('auditSearchPlaceholder')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <kbd className="kbd" aria-hidden="true">
            /
          </kbd>
        </div>
        <div className="segmented" role="group" aria-label={t('colTarget')}>
          {(
            [
              ['', t('all')],
              ['fish', t('tabFish')],
              ['donor', t('tabDonors')],
              ['inventory', t('auditInventory')],
              ['webhook', t('auditWebhooks')],
              ['export', t('auditExports')],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val || 'all'}
              type="button"
              className="seg-btn"
              aria-pressed={targetType === val}
              onClick={() => {
                setPage(1);
                setTargetType(val);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {activeFilterCount > 0 && (
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              setPage(1);
              setTargetType('');
              setSearchInput('');
              setSearch('');
            }}
          >
            {t('reset')} ({activeFilterCount})
          </button>
        )}
      </div>

      <div className={`results ${loading ? 'loading' : ''}`} aria-live="polite" aria-busy={loading}>
        {loading && data && <div className="table-progress" aria-hidden="true" />}
        {error ? (
          <div className="error-state" role="alert">
            <p className="error">{error}</p>
            <button type="button" className="secondary small" onClick={() => void fetchAudit()}>
              {t('retry')}
            </button>
          </div>
        ) : !data ? (
          <TableSkeleton columns={6} rows={6} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t('colWhen')}</th>
                    <th scope="col">{t('colAction')}</th>
                    <th scope="col">{t('colTarget')}</th>
                    <th scope="col">{t('colChanges')}</th>
                    <th scope="col">{t('colReason')}</th>
                    <th scope="col">{t('colActor')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty">
                        {t('noAuditMatch')}
                      </td>
                    </tr>
                  ) : (
                    data.items.map((entry) => (
                      <tr
                        key={entry.id}
                        className="clickable"
                        tabIndex={0}
                        onClick={() => {
                          if (window.getSelection()?.toString().trim()) return;
                          onOpenAudit(entry);
                        }}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenAudit(entry);
                          }
                        }}
                      >
                        <td
                          data-label={t('colWhen')}
                          title={dateTimeFormat.format(new Date(entry.createdAt))}
                        >
                          {relativeTime(entry.createdAt, lang)}
                        </td>
                        <td data-label={t('colAction')} className="mono">
                          {entry.action}
                        </td>
                        <td data-label={t('colTarget')} onClick={(e) => e.stopPropagation()}>
                          {entry.targetType === 'export' ? (
                            <span className="mono">{entry.targetId}</span>
                          ) : (
                            <button
                              type="button"
                              className="link"
                              onClick={() =>
                                entry.targetType === 'fish'
                                  ? onOpenFish(entry.targetId)
                                  : onOpenDonor(entry.targetId)
                              }
                            >
                              {entry.targetType} {entry.targetId.slice(0, 8)}
                            </button>
                          )}
                        </td>
                        <td data-label={t('colChanges')} className="wrap">
                          {describeChanges(entry.changes)}
                        </td>
                        <td data-label={t('colReason')} className="wrap">
                          {entry.reason ?? '—'}
                        </td>
                        <td data-label={t('colActor')} className="mono muted">
                          {entry.actorIp ?? '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              pageCount={data.pageCount}
              t={t}
              onChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
}
