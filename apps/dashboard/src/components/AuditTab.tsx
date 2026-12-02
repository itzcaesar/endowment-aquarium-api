import { useCallback, useEffect, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { dateTimeFormat, describeChanges, relativeTime } from '../i18n';
import type { AuditEntry, Paginated } from '../types';
import { Pagination } from './UiPrimitives';

export function AuditTab({
  client,
  refreshSignal,
  onOpenFish,
  onOpenDonor,
}: {
  client: AdminClient;
  refreshSignal: number;
  onOpenFish: (fishId: string) => void;
  onOpenDonor: (donorId: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [targetType, setTargetType] = useState('');
  const [data, setData] = useState<Paginated<AuditEntry> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await client.request<Paginated<AuditEntry>>(
        'GET',
        `/audit${buildQuery({ page, pageSize: 25, targetType })}`,
      );
      setData(res);
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load audit log');
      }
    } finally {
      setLoading(false);
    }
  }, [client, page, targetType]);

  useEffect(() => {
    void fetchAudit();
  }, [fetchAudit, refreshSignal]);

  return (
    <div className="card">
      <header className="card-head">
        <div>
          <h3>Audit log</h3>
          <p className="muted">Append-only log of every admin action, newest first.</p>
        </div>
      </header>

      <div className="filters">
        <div className="segmented" role="group" aria-label="Target type">
          {(
            [
              ['', 'All'],
              ['fish', 'Fish'],
              ['donor', 'Donors'],
              ['inventory', 'Inventory'],
              ['export', 'Exports'],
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
      </div>

      <div className={`results ${loading ? 'loading' : ''}`} aria-live="polite">
        {error ? (
          <p className="error">{error}</p>
        ) : !data ? (
          <p className="empty">Loading audit log…</p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Action</th>
                    <th scope="col">Target</th>
                    <th scope="col">Changes</th>
                    <th scope="col">Reason</th>
                    <th scope="col">Actor / IP</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty">
                        No admin changes recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.items.map((entry) => (
                      <tr key={entry.id}>
                        <td title={dateTimeFormat.format(new Date(entry.createdAt))}>
                          {relativeTime(entry.createdAt)}
                        </td>
                        <td className="mono">{entry.action}</td>
                        <td>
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
                        <td className="wrap">{describeChanges(entry.changes)}</td>
                        <td className="wrap">{entry.reason ?? '—'}</td>
                        <td className="mono muted">{entry.actorIp ?? '—'}</td>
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
