import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { dateTimeFormat, relativeTime, rupiahFormat } from '../i18n';
import type { AdminDonation, DonationFilters, Paginated } from '../types';
import { CopyButton, Pagination, TierTag } from './UiPrimitives';

const DEFAULT_FILTERS: DonationFilters = {
  search: '',
  status: 'all',
  source: 'all',
};

export function DonationsTab({
  client,
  filters,
  refreshSignal,
  onChangeFilters,
  onOpenDonor,
  onToast,
}: {
  client: AdminClient;
  filters: DonationFilters;
  refreshSignal: number;
  onChangeFilters: (next: DonationFilters) => void;
  onOpenDonor: (donorId: string) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(filters.search);
  const [data, setData] = useState<Paginated<AdminDonation> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    const onSlash = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onSlash);
    return () => window.removeEventListener('keydown', onSlash);
  }, []);

  const fetchDonations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await client.request<Paginated<AdminDonation>>(
        'GET',
        `/donations${buildQuery({
          page,
          pageSize: 25,
          search: filters.search,
          status: filters.status,
          source: filters.source,
        })}`,
      );
      setData(res);
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load donations');
      }
    } finally {
      setLoading(false);
    }
  }, [client, page, filters]);

  useEffect(() => {
    void fetchDonations();
  }, [fetchDonations, refreshSignal]);

  const hasCustomFilters =
    filters.search !== '' || filters.status !== 'all' || filters.source !== 'all';

  return (
    <div className="card">
      <header className="card-head">
        <div>
          <h3>Donations ledger</h3>
          <p className="muted">
            Every confirmed and refunded donation across NIK syncs and webhooks. Click a row to open
            the donor profile.
          </p>
        </div>
        <button
          type="button"
          className="ghost small"
          disabled={exporting}
          onClick={async () => {
            setExporting(true);
            try {
              await client.downloadCsv('donations.csv');
              onToast('Donations CSV downloaded (recorded in audit log)');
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
          ref={searchRef}
          type="search"
          aria-label="Search donations"
          placeholder="Search donation ref, donor name, NIK, email, or external ID (press /)"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <div className="segmented" role="group" aria-label="Donation status">
          {(
            [
              ['all', 'All'],
              ['confirmed', 'Confirmed'],
              ['refunded', 'Refunded'],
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
        <select
          aria-label="Source"
          value={filters.source}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({
              ...filters,
              source: e.target.value as DonationFilters['source'],
            });
          }}
        >
          <option value="all">All donor types</option>
          <option value="nik">NIK linked</option>
          <option value="webhook">Webhook only</option>
        </select>
        {hasCustomFilters && (
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              setSearchInput('');
              setPage(1);
              onChangeFilters(DEFAULT_FILTERS);
            }}
          >
            Reset
          </button>
        )}
      </div>

      <div className={`results ${loading ? 'loading' : ''}`} aria-live="polite">
        {error ? (
          <p className="error">{error}</p>
        ) : !data ? (
          <p className="empty">Loading donations…</p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Donated</th>
                    <th scope="col">Donation Ref</th>
                    <th scope="col">Donor</th>
                    <th scope="col">Tier</th>
                    <th scope="col">Source</th>
                    <th scope="col" className="num">
                      Amount
                    </th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="empty">
                        No donations match these filters.
                      </td>
                    </tr>
                  ) : (
                    data.items.map((item) => (
                      <tr
                        key={item.id}
                        className="clickable"
                        tabIndex={0}
                        onClick={() => onOpenDonor(item.donorId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onOpenDonor(item.donorId);
                        }}
                      >
                        <td title={dateTimeFormat.format(new Date(item.donatedAt))}>
                          {relativeTime(item.donatedAt)}
                        </td>
                        <td className="mono">
                          {item.externalDonationId}
                          <CopyButton
                            value={item.externalDonationId}
                            onCopied={(msg) => onToast(msg)}
                          />
                        </td>
                        <td>
                          <strong>{item.donorName ?? 'Anonymous donor'}</strong>
                          <div className="muted mono">
                            {item.donorNik ?? item.donorEmail ?? item.donorExternalId ?? '—'}
                          </div>
                        </td>
                        <td>
                          <TierTag code={item.donorTierCode} />
                        </td>
                        <td className="mono">{item.source}</td>
                        <td className="num">{rupiahFormat.format(item.amount)}</td>
                        <td>
                          <span
                            className={`pill-tag ${item.status === 'confirmed' ? 'is-good' : 'is-critical'}`}
                          >
                            <span className="dot" aria-hidden="true" />
                            {item.status === 'confirmed' ? 'Confirmed' : 'Refunded'}
                          </span>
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
