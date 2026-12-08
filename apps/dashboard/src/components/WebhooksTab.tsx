import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { dateTimeFormat, relativeTime, rupiahFormat } from '../i18n';
import type { AdminWebhook, Lang, Paginated, WebhookFilters } from '../types';
import {
  ConfirmButton,
  CopyButton,
  DownloadIcon,
  NavIcon,
  Pagination,
  SearchIcon,
  TableSkeleton,
  WebhookStatusPill,
  useSlashFocus,
} from './UiPrimitives';

const DEFAULT_FILTERS: WebhookFilters = {
  status: 'all',
  search: '',
};

export function WebhookDetailDrawer({
  client,
  webhook,
  t,
  onSearchDonation,
  onReplayed,
  onToast,
}: {
  client?: AdminClient;
  webhook: AdminWebhook;
  t?: (key: string) => string;
  onSearchDonation: (donationRef: string) => void;
  onReplayed?: (next: AdminWebhook) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [replayReason, setReplayReason] = useState('');
  const [replayError, setReplayError] = useState('');
  const payloadJson = JSON.stringify(webhook.payload ?? {}, null, 2);
  const canReplay = client && (webhook.status === 'failed' || webhook.status === 'received');

  return (
    <div>
      <div className="summary">
        <WebhookStatusPill status={webhook.status} t={t} />
        <span className={`pill-tag ${webhook.signatureValid ? 'is-good' : 'is-critical'}`}>
          {webhook.signatureValid ? 'HMAC valid' : 'HMAC invalid'}
        </span>
        <span className="muted mono">{webhook.source}</span>
      </div>

      <dl className="detail-grid">
        <div>
          <dt>{t?.('colEventId') ?? 'Event ID'}</dt>
          <dd className="mono">
            {webhook.externalEventId}
            <CopyButton value={webhook.externalEventId} t={t} onCopied={(m) => onToast(m)} />
          </dd>
        </div>
        <div>
          <dt>{t?.('colEvent') ?? 'Event type'}</dt>
          <dd className="mono">{webhook.eventType}</dd>
        </div>
        <div>
          <dt>{t?.('colReceived') ?? 'Received'}</dt>
          <dd>{dateTimeFormat.format(new Date(webhook.receivedAt))}</dd>
        </div>
        <div>
          <dt>{t?.('processed') ?? 'Processed'}</dt>
          <dd>
            {webhook.processedAt ? dateTimeFormat.format(new Date(webhook.processedAt)) : '—'}
          </dd>
        </div>
        <div>
          <dt>Attempts</dt>
          <dd>{webhook.processingAttempts}</dd>
        </div>
        <div>
          <dt>{t?.('colAmount') ?? 'Amount'}</dt>
          <dd>{webhook.amount !== null ? rupiahFormat.format(webhook.amount) : '—'}</dd>
        </div>
        <div>
          <dt>{t?.('colDonationRef') ?? 'Donation ref'}</dt>
          <dd className="mono">
            {webhook.donationId ?? '—'}
            {webhook.donationId && (
              <CopyButton value={webhook.donationId} t={t} onCopied={(m) => onToast(m)} />
            )}
          </dd>
        </div>
        <div>
          <dt>Error message</dt>
          <dd className={webhook.errorMessage ? 'error' : 'muted'}>
            {webhook.errorMessage ?? 'None'}
          </dd>
        </div>
      </dl>

      <div className="actions" style={{ marginBottom: '12px' }}>
        <CopyButton
          value={payloadJson}
          label={t?.('drawerCopyPayload') ?? 'Copy JSON payload'}
          t={t}
          onCopied={(m) => onToast(m)}
        />
        {webhook.donationId && (
          <button
            type="button"
            className="secondary small"
            onClick={() => onSearchDonation(webhook.donationId!)}
          >
            {t?.('drawerFindDonation') ?? 'Find in donations ledger'}
          </button>
        )}
      </div>

      {canReplay && (
        <section className="section">
          <div className="stack">
            <div className="field">
              <label htmlFor="webhook-replay-reason">{t?.('drawerReason') ?? 'Reason'}</label>
              <input
                id="webhook-replay-reason"
                type="text"
                maxLength={500}
                placeholder={t?.('drawerReasonHint') ?? 'Optional audit reason for replay'}
                value={replayReason}
                onChange={(e) => setReplayReason(e.target.value)}
              />
            </div>
            {replayError && (
              <p className="error" role="alert">
                {replayError}
              </p>
            )}
            <div className="actions">
              <ConfirmButton
                label={t?.('replayWebhook') ?? 'Replay webhook'}
                confirmLabel={t?.('confirmReplayWebhook') ?? 'Confirm replay'}
                tone="primary"
                onConfirm={async () => {
                  if (!client) return;
                  setReplayError('');
                  try {
                    const res = await client.request<{
                      replayed: boolean;
                      duplicate: boolean;
                      webhook: AdminWebhook | null;
                    }>('POST', `/webhooks/${webhook.id}/replay`, {
                      reason: replayReason.trim() || undefined,
                    });
                    onToast(res.duplicate ? 'Replayed (duplicate skipped)' : 'Webhook replayed');
                    if (res.webhook) onReplayed?.(res.webhook);
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Replay failed';
                    setReplayError(msg);
                    onToast(msg, 'critical');
                  }
                }}
              />
            </div>
          </div>
        </section>
      )}

      <section className="section">
        <h3>{t?.('drawerRawPayload') ?? 'Raw webhook payload'}</h3>
        <pre className="json-pre">{payloadJson}</pre>
      </section>
    </div>
  );
}

export function WebhooksTab({
  client,
  filters,
  lang,
  t,
  refreshSignal,
  onChangeFilters,
  onOpenWebhook,
  onToast,
}: {
  client: AdminClient;
  filters: WebhookFilters;
  lang: Lang;
  t: (key: string) => string;
  refreshSignal: number;
  onChangeFilters: (next: WebhookFilters) => void;
  onOpenWebhook: (webhook: AdminWebhook) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(filters.search);
  const [data, setData] = useState<Paginated<AdminWebhook> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const reqSeqRef = useRef(0);

  useSlashFocus(searchRef);

  useEffect(() => {
    setSearchInput(filters.search);
    setPage(1);
  }, [filters]);

  useEffect(() => {
    const handle = setTimeout(() => {
      if (searchInput.trim() !== filters.search) {
        onChangeFilters({ ...filters, search: searchInput.trim() });
      }
    }, 240);
    return () => clearTimeout(handle);
  }, [searchInput, filters, onChangeFilters]);

  const fetchWebhooks = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await client.request<Paginated<AdminWebhook>>(
        'GET',
        `/webhooks${buildQuery({
          page,
          pageSize: 25,
          status: filters.status,
          search: filters.search,
        })}`,
      );
      if (seq !== reqSeqRef.current) return;
      setData(res);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load webhooks');
      }
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [client, page, filters]);

  useEffect(() => {
    void fetchWebhooks();
  }, [fetchWebhooks, refreshSignal]);

  const activeFilterCount = (filters.status !== 'all' ? 1 : 0) + (filters.search !== '' ? 1 : 0);

  return (
    <div className="card">
      <header className="card-head">
        <div>
          <h3 className="card-title-row">
            <NavIcon tab="webhooks" className="card-title-icon" />
            <span>{t('webhooksTitle')}</span>
          </h3>
          <p className="muted">{t('webhooksSub')}</p>
        </div>
        <button
          type="button"
          className="ghost small"
          disabled={exporting}
          onClick={async () => {
            setExporting(true);
            try {
              await client.downloadCsv('webhooks.csv');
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
            aria-label={t('webhooksTitle')}
            placeholder={t('webhooksSearchPlaceholder')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <kbd className="kbd" aria-hidden="true">
            /
          </kbd>
        </div>
        <div className="segmented" role="group" aria-label={t('colStatus')}>
          {(
            [
              ['all', t('all')],
              ['failed', t('failed')],
              ['duplicate', t('duplicate')],
              ['processed', t('processed')],
              ['received', t('pending')],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className="seg-btn"
              aria-pressed={filters.status === val}
              onClick={() => {
                setPage(1);
                onChangeFilters({ ...filters, status: val });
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
              setSearchInput('');
              setPage(1);
              onChangeFilters(DEFAULT_FILTERS);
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
            <button type="button" className="secondary small" onClick={() => void fetchWebhooks()}>
              {t('retry')}
            </button>
          </div>
        ) : !data ? (
          <TableSkeleton columns={7} rows={6} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t('colReceived')}</th>
                    <th scope="col">{t('colEventId')}</th>
                    <th scope="col">{t('colEvent')}</th>
                    <th scope="col">{t('colStatus')}</th>
                    <th scope="col">HMAC</th>
                    <th scope="col" className="num">
                      {t('colAmount')}
                    </th>
                    <th scope="col">Details / Error</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="empty">
                        {t('noWebhooksMatch')}
                      </td>
                    </tr>
                  ) : (
                    data.items.map((wh) => (
                      <tr
                        key={wh.id}
                        className="clickable"
                        tabIndex={0}
                        onClick={() => {
                          if (window.getSelection()?.toString().trim()) return;
                          onOpenWebhook(wh);
                        }}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenWebhook(wh);
                          }
                        }}
                      >
                        <td
                          data-label={t('colReceived')}
                          title={dateTimeFormat.format(new Date(wh.receivedAt))}
                        >
                          {relativeTime(wh.receivedAt, lang)}
                        </td>
                        <td data-label={t('colEventId')} className="mono">
                          {wh.externalEventId}
                        </td>
                        <td data-label={t('colEvent')} className="mono">
                          {wh.eventType}
                        </td>
                        <td data-label={t('colStatus')}>
                          <WebhookStatusPill status={wh.status} t={t} />
                        </td>
                        <td data-label="HMAC">
                          <span
                            className={`pill-tag ${wh.signatureValid ? 'is-good' : 'is-critical'}`}
                          >
                            {wh.signatureValid ? 'Valid' : 'Invalid'}
                          </span>
                        </td>
                        <td data-label={t('colAmount')} className="num">
                          {wh.amount !== null ? rupiahFormat.format(wh.amount) : '—'}
                        </td>
                        <td data-label="Details" className="wrap">
                          {wh.errorMessage ?? (wh.donationId ? `Ref: ${wh.donationId}` : '—')}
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
