import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { numberFormat, relativeTime, rupiahFormat } from '../i18n';
import type { AdminCatalog, AdminDonor, DonorFilters, Paginated } from '../types';
import {
  CopyButton,
  Pagination,
  SearchIcon,
  TableSkeleton,
  TierTag,
  useSlashFocus,
} from './UiPrimitives';

const DEFAULT_FILTERS: DonorFilters = {
  search: '',
  tier: '',
  source: 'all',
  sort: 'newest',
};

export function DonorsTab({
  client,
  catalog,
  filters,
  refreshSignal,
  onChangeFilters,
  onOpenDonor,
  onSyncNik,
  onToast,
}: {
  client: AdminClient;
  catalog: AdminCatalog | null;
  filters: DonorFilters;
  refreshSignal: number;
  onChangeFilters: (next: DonorFilters) => void;
  onOpenDonor: (donorId: string) => void;
  onSyncNik: () => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(filters.search);
  const [data, setData] = useState<Paginated<AdminDonor> | null>(null);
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

  const fetchDonors = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await client.request<Paginated<AdminDonor>>(
        'GET',
        `/donors${buildQuery({
          page,
          pageSize: 20,
          search: filters.search,
          tier: filters.tier,
          source: filters.source,
          sort: filters.sort,
        })}`,
      );
      if (seq !== reqSeqRef.current) return;
      setData(res);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load donors');
      }
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [client, page, filters]);

  useEffect(() => {
    void fetchDonors();
  }, [fetchDonors, refreshSignal]);

  const activeFilterCount =
    (filters.search !== '' ? 1 : 0) +
    (filters.tier !== '' ? 1 : 0) +
    (filters.source !== 'all' ? 1 : 0) +
    (filters.sort !== 'newest' ? 1 : 0);

  return (
    <div className="card">
      <header className="card-head">
        <div>
          <h3>Donors</h3>
          <p className="muted">
            Full donor profiles including NIK, email, external ID, and wallet balances.
          </p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="ghost small"
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await client.downloadCsv('donors.csv');
                onToast('Donors CSV downloaded (recorded in audit log)');
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Export failed', 'critical');
              } finally {
                setExporting(false);
              }
            }}
          >
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button type="button" className="small" onClick={onSyncNik}>
            Sync NIK
          </button>
        </div>
      </header>

      <div className="filters">
        <div className="search-field">
          <SearchIcon className="search-icon" />
          <input
            ref={searchRef}
            type="search"
            aria-label="Search donors"
            placeholder="Search name, NIK, email, external ID, or slug"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <kbd className="kbd" aria-hidden="true">
            /
          </kbd>
        </div>
        <div className="segmented" role="group" aria-label="Source">
          {(
            [
              ['all', 'All'],
              ['nik', 'NIK'],
              ['webhook', 'Webhook'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className="seg-btn"
              aria-pressed={filters.source === val}
              onClick={() => {
                setPage(1);
                onChangeFilters({ ...filters, source: val });
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          aria-label="Tier"
          value={filters.tier}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, tier: e.target.value });
          }}
        >
          <option value="">All tiers</option>
          {(catalog?.tiers ?? []).map((t) => (
            <option key={t.code} value={t.code}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort donors"
          value={filters.sort}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, sort: e.target.value as DonorFilters['sort'] });
          }}
        >
          <option value="newest">Sort: Newest</option>
          <option value="donation_desc">Sort: Highest donation</option>
          <option value="points_desc">Sort: Most points</option>
          <option value="synced_desc">Sort: Recently synced</option>
        </select>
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
            <button type="button" className="secondary small" onClick={() => void fetchDonors()}>
              Retry
            </button>
          </div>
        ) : !data ? (
          <TableSkeleton columns={9} rows={6} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Donor</th>
                    <th scope="col">NIK</th>
                    <th scope="col">Email</th>
                    <th scope="col">Source</th>
                    <th scope="col">Tier</th>
                    <th scope="col" className="num">
                      Total donation
                    </th>
                    <th scope="col" className="num">
                      Active fish
                    </th>
                    <th scope="col" className="num">
                      Points
                    </th>
                    <th scope="col">Last synced</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="empty">
                        No donors match.
                      </td>
                    </tr>
                  ) : (
                    data.items.map((donor) => (
                      <tr
                        key={donor.id}
                        className="clickable"
                        tabIndex={0}
                        onClick={() => {
                          if (window.getSelection()?.toString().trim()) return;
                          onOpenDonor(donor.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenDonor(donor.id);
                          }
                        }}
                      >
                        <td>
                          <strong>{donor.name ?? 'Anonymous donor'}</strong>
                          <div className="muted">
                            {donor.showNamePublicly ? 'Public name' : 'Hidden publicly'}
                            {donor.externalId ? ` · ${donor.externalId}` : ''}
                          </div>
                        </td>
                        <td className="mono">
                          {donor.nik ?? '—'}
                          {donor.nik && (
                            <CopyButton value={donor.nik} onCopied={(msg) => onToast(msg)} />
                          )}
                        </td>
                        <td className="mono">{donor.email ?? '—'}</td>
                        <td>{donor.source === 'nik' ? 'NIK' : 'Webhook'}</td>
                        <td>
                          <TierTag code={donor.tierCode} />
                        </td>
                        <td className="num">{rupiahFormat.format(donor.totalDonation)}</td>
                        <td className="num">{numberFormat.format(donor.activeFish)}</td>
                        <td className="num">{numberFormat.format(donor.points)}</td>
                        <td>{relativeTime(donor.lastSyncedAt)}</td>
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
