import { useCallback, useEffect, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { dateTimeFormat, relativeTime, rupiahFormat } from '../i18n';
import type { AdminWebhook, Paginated, WebhookFilters } from '../types';
import { Pagination, WebhookStatusPill } from './UiPrimitives';

export function WebhooksTab({
  client,
  filters,
  refreshSignal,
  onChangeFilters,
  onToast,
}: {
  client: AdminClient;
  filters: WebhookFilters;
  refreshSignal: number;
  onChangeFilters: (next: WebhookFilters) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(filters.search);
  const [data, setData] = useState<Paginated<AdminWebhook> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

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
      setData(res);
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load webhooks');
      }
    } finally {
      setLoading(false);
    }
  }, [client, page, filters]);

  useEffect(() => {
    void fetchWebhooks();
  }, [fetchWebhooks, refreshSignal]);

  return (
    <div className="card">
      <header className="card-head">
        <div>
          <h3>Webhooks</h3>
          <p className="muted">
            Inbound signed webhooks from Endowment. Inspect failures, duplicates, and HMAC
            verification.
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
        <input
          type="search"
          aria-label="Search webhooks"
          placeholder="Search event ID, event type, or error message"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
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
      </div>

      <div className={`results ${loading ? 'loading' : ''}`} aria-live="polite">
        {error ? (
          <p className="error">{error}</p>
        ) : !data ? (
          <p className="empty">Loading webhooks…</p>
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
                      <tr key={wh.id}>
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
