import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { numberFormat, relativeTime, rupiahFormat } from '../i18n';
import type { AdminCatalog, AdminDonor, DonorFilters, Lang, Paginated } from '../types';
import {
  CopyButton,
  DownloadIcon,
  KeyIcon,
  NavIcon,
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
  lang,
  t,
  refreshSignal,
  onChangeFilters,
  onOpenDonor,
  onSyncNik,
  onToast,
}: {
  client: AdminClient;
  catalog: AdminCatalog | null;
  filters: DonorFilters;
  lang: Lang;
  t: (key: string) => string;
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
          <h3 className="card-title-row">
            <NavIcon tab="donors" className="card-title-icon" />
            <span>{t('donorsTitle')}</span>
          </h3>
          <p className="muted">{t('donorsSub')}</p>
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
          <button type="button" className="small" onClick={onSyncNik}>
            <KeyIcon />
            <span>{t('syncNik')}</span>
          </button>
        </div>
      </header>

      <div className="filters">
        <div className="search-field">
          <SearchIcon className="search-icon" />
          <input
            ref={searchRef}
            type="search"
            aria-label={t('donorsTitle')}
            placeholder={t('donorsSearchPlaceholder')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <kbd className="kbd" aria-hidden="true">
            /
          </kbd>
        </div>
        <div className="segmented" role="group" aria-label={t('colSource')}>
          {(
            [
              ['all', t('all')],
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
          aria-label={t('colTier')}
          value={filters.tier}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, tier: e.target.value });
          }}
        >
          <option value="">{t('allTiers')}</option>
          {(catalog?.tiers ?? []).map((tier) => (
            <option key={tier.code} value={tier.code}>
              {tier.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t('donorsTitle')}
          value={filters.sort}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, sort: e.target.value as DonorFilters['sort'] });
          }}
        >
          <option value="newest">{t('sortNewest')}</option>
          <option value="donation_desc">{t('sortDonation')}</option>
          <option value="points_desc">{t('sortPoints')}</option>
          <option value="synced_desc">{t('sortSynced')}</option>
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
            {t('reset')} ({activeFilterCount})
          </button>
        )}
      </div>

      <div className={`results ${loading ? 'loading' : ''}`} aria-live="polite" aria-busy={loading}>
        {loading && data && <div className="table-progress" aria-hidden="true" />}
        {error ? (
          <div className="error-state" role="alert">
            <p className="error">{error}</p>
            <button type="button" className="secondary small" onClick={() => void fetchDonors()}>
              {t('retry')}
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
                    <th scope="col">{t('colDonor')}</th>
                    <th scope="col">NIK</th>
                    <th scope="col">Email</th>
                    <th scope="col">{t('colSource')}</th>
                    <th scope="col">{t('colTier')}</th>
                    <th scope="col" className="num">
                      {t('colTotalDonation')}
                    </th>
                    <th scope="col" className="num">
                      {t('colActiveFish')}
                    </th>
                    <th scope="col" className="num">
                      {t('colPoints')}
                    </th>
                    <th scope="col">{t('colLastSynced')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="empty">
                        {t('noDonorsMatch')}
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
                        <td data-label={t('colDonor')}>
                          <strong>{donor.name ?? t('anonymousDonor')}</strong>
                          <div className="muted">
                            {donor.showNamePublicly ? t('publicName') : t('hiddenPublicly')}
                            {donor.externalId ? ` · ${donor.externalId}` : ''}
                          </div>
                        </td>
                        <td data-label="NIK" className="mono">
                          {donor.nik ?? '—'}
                          {donor.nik && (
                            <CopyButton value={donor.nik} t={t} onCopied={(msg) => onToast(msg)} />
                          )}
                        </td>
                        <td data-label="Email" className="mono">
                          {donor.email ? (
                            <span className="email-cell">
                              <span className="email-text" title={donor.email}>
                                {donor.email}
                              </span>
                              <CopyButton
                                value={donor.email}
                                t={t}
                                onCopied={(msg) => onToast(msg)}
                              />
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td data-label={t('colSource')}>
                          {donor.source === 'nik' ? 'NIK' : 'Webhook'}
                        </td>
                        <td data-label={t('colTier')}>
                          <TierTag code={donor.tierCode} t={t} />
                        </td>
                        <td data-label={t('colTotalDonation')} className="num">
                          {rupiahFormat.format(donor.totalDonation)}
                        </td>
                        <td data-label={t('colActiveFish')} className="num">
                          {numberFormat.format(donor.activeFish)}
                        </td>
                        <td data-label={t('colPoints')} className="num">
                          {numberFormat.format(donor.points)}
                        </td>
                        <td data-label={t('colLastSynced')}>
                          {relativeTime(donor.lastSyncedAt, lang)}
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
