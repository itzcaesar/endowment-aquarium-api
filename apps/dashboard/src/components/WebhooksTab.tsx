import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { dateTimeFormat, relativeTime, rupiahFormat } from '../i18n';
import type { AdminWebhook, Paginated, WebhookFilters } from '../types';
import {
  CopyButton,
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
  webhook,
  onSearchDonation,
  onToast,
}: {
  webhook: AdminWebhook;
  onSearchDonation: (donationRef: string) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const payloadJson = JSON.stringify(webhook.payload ?? {}, null, 2);

  return (
    <div>
      <div className="summary">
        <WebhookStatusPill status={webhook.status} />
        <span className={`pill-tag ${webhook.signatureValid ? 'is-good' : 'is-critical'}`}>
          {webhook.signatureValid ? 'HMAC valid' : 'HMAC invalid'}
        </span>
        <span className="muted mono">{webhook.source}</span>
      </div>

      <dl className="detail-grid">
        <div>
          <dt>Event ID</dt>
          <dd className="mono">
            {webhook.externalEventId}
            <CopyButton value={webhook.externalEventId} onCopied={(m) => onToast(m)} />
          </dd>
        </div>
        <div>
          <dt>Event type</dt>
          <dd className="mono">{webhook.eventType}</dd>
        </div>
        <div>
          <dt>Received</dt>
          <dd>{dateTimeFormat.format(new Date(webhook.receivedAt))}</dd>
        </div>
        <div>
          <dt>Processed</dt>
          <dd>
            {webhook.processedAt ? dateTimeFormat.format(new Date(webhook.processedAt)) : '—'}
          </dd>
        </div>
        <div>
          <dt>Attempts</dt>
          <dd>{webhook.processingAttempts}</dd>
        </div>
        <div>
          <dt>Amount</dt>
          <dd>{webhook.amount !== null ? rupiahFormat.format(webhook.amount) : '—'}</dd>
        </div>
        <div>
          <dt>Donation ref</dt>
          <dd className="mono">
            {webhook.donationId ?? '—'}
            {webhook.donationId && (
              <CopyButton value={webhook.donationId} onCopied={(m) => onToast(m)} />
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
          label="Copy JSON payload"
          onCopied={() => onToast('Copied webhook payload JSON')}
        />
        {webhook.donationId && (
          <button
            type="button"
            className="secondary small"
            onClick={() => onSearchDonation(webhook.donationId!)}
          >
            Find in donations ledger
          </button>
        )}
      </div>

      <section className="section">
        <h3>Raw webhook payload</h3>
        <pre className="json-pre">{payloadJson}</pre>
      </section>
    </div>
  );
}

export function WebhooksTab({
  client,
  filters,
  refreshSignal,
  onChangeFilters,
  onOpenWebhook,
  onToast,
}: {
  client: AdminClient;
  filters: WebhookFilters;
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
          <h3>Webhooks</h3>
          <p className="muted">
            Inbound signed webhooks from Endowment. Click any row to inspect the full JSON payload.
          </p>
        </div>
        <button
          type="button"
          className="ghost small"
          disabled={exporting}
          onClick={async () => {
            setExporting(true);
            try {
              await client.downloadCsv('webhooks.csv');
              onToast('Webhooks CSV downloaded (recorded in audit log)');
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Export failed', 'critical');
            } finally {
              setExporting(false);
            }
          }}
        >
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </header>

      <div className="filters">
        <div className="search-field">
          <SearchIcon className="search-icon" />
          <input
            ref={searchRef}
            type="search"
            aria-label="Search webhooks"
            placeholder="Search event ID, event type, or error message"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <kbd className="kbd" aria-hidden="true">
            /
          </kbd>
        </div>
        <div className="segmented" role="group" aria-label="Webhook status">
          {(
            [
              ['all', 'All'],
              ['failed', 'Failed'],
              ['duplicate', 'Duplicate'],
              ['processed', 'Processed'],
              ['received', 'Pending'],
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
            Reset ({activeFilterCount})
          </button>
        )}
      </div>

      <div className={`results ${loading ? 'loading' : ''}`} aria-live="polite" aria-busy={loading}>
        {loading && data && <div className="table-progress" aria-hidden="true" />}
        {error ? (
          <div className="error-state" role="alert">
            <p className="error">{error}</p>
            <button type="button" className="secondary small" onClick={() => void fetchWebhooks()}>
              Retry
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
                    <th scope="col">Received</th>
                    <th scope="col">Event ID</th>
                    <th scope="col">Type</th>
                    <th scope="col">Status</th>
                    <th scope="col">HMAC</th>
                    <th scope="col" className="num">
                      Amount
                    </th>
                    <th scope="col">Details / Error</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="empty">
                        No webhooks match these filters.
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
                        <td title={dateTimeFormat.format(new Date(wh.receivedAt))}>
                          {relativeTime(wh.receivedAt)}
                        </td>
                        <td className="mono">{wh.externalEventId}</td>
                        <td className="mono">{wh.eventType}</td>
                        <td>
                          <WebhookStatusPill status={wh.status} />
                        </td>
                        <td>
                          <span
                            className={`pill-tag ${wh.signatureValid ? 'is-good' : 'is-critical'}`}
                          >
                            {wh.signatureValid ? 'Valid' : 'Invalid'}
                          </span>
                        </td>
                        <td className="num">
                          {wh.amount !== null ? rupiahFormat.format(wh.amount) : '—'}
                        </td>
                        <td className="wrap">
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
              onChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
}
