import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { dateTimeFormat, relativeTime, rupiahFormat } from '../i18n';
import type { AdminDonation, DonationFilters, Lang, Paginated } from '../types';
import {
  CopyButton,
  DownloadIcon,
  NavIcon,
  Pagination,
  SearchIcon,
  TableSkeleton,
  TierTag,
  useSlashFocus,
} from './UiPrimitives';

const DEFAULT_FILTERS: DonationFilters = {
  search: '',
  status: 'all',
  source: 'all',
};

export function DonationsTab({
  client,
  filters,
  lang,
  t,
  refreshSignal,
  onChangeFilters,
  onOpenDonor,
  onToast,
}: {
  client: AdminClient;
  filters: DonationFilters;
  lang: Lang;
  t: (key: string) => string;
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

  const fetchDonations = useCallback(async () => {
    const seq = ++reqSeqRef.current;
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
      if (seq !== reqSeqRef.current) return;
      setData(res);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load donations');
      }
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [client, page, filters]);

  useEffect(() => {
    void fetchDonations();
  }, [fetchDonations, refreshSignal]);

  const activeFilterCount =
    (filters.search !== '' ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0) +
    (filters.source !== 'all' ? 1 : 0);

  return (
    <div className="card">
      <header className="card-head">
        <div>
          <h3 className="card-title-row">
            <NavIcon tab="donations" className="card-title-icon" />
            <span>{t('donationsTitle')}</span>
          </h3>
          <p className="muted">{t('donationsSub')}</p>
        </div>
        <button
          type="button"
          className="ghost small"
          disabled={exporting}
          onClick={async () => {
            setExporting(true);
            try {
              await client.downloadCsv('donations.csv');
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
            aria-label={t('donationsTitle')}
            placeholder={t('donationsSearchPlaceholder')}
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
              ['confirmed', t('confirmedLabel')],
              ['refunded', t('refunded')],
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
          aria-label={t('colSource')}
          value={filters.source}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({
              ...filters,
              source: e.target.value as DonationFilters['source'],
            });
          }}
        >
          <option value="all">{t('allDonorTypes')}</option>
          <option value="nik">{t('nikLinked')}</option>
          <option value="webhook">{t('webhookOnly')}</option>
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
            <button type="button" className="secondary small" onClick={() => void fetchDonations()}>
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
                    <th scope="col">{t('colDonated')}</th>
                    <th scope="col">{t('colDonationRef')}</th>
                    <th scope="col">{t('colDonor')}</th>
                    <th scope="col">{t('colTier')}</th>
                    <th scope="col">{t('colSource')}</th>
                    <th scope="col" className="num">
                      {t('colAmount')}
                    </th>
                    <th scope="col">{t('colStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="empty">
                        {t('noDonationsMatch')}
                      </td>
                    </tr>
                  ) : (
                    data.items.map((item) => (
                      <tr
                        key={item.id}
                        className="clickable"
                        tabIndex={0}
                        onClick={() => {
                          if (window.getSelection()?.toString().trim()) return;
                          onOpenDonor(item.donorId);
                        }}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenDonor(item.donorId);
                          }
                        }}
                      >
                        <td
                          data-label={t('colDonated')}
                          title={dateTimeFormat.format(new Date(item.donatedAt))}
                        >
                          {relativeTime(item.donatedAt, lang)}
                        </td>
                        <td data-label={t('colDonationRef')} className="mono">
                          {item.externalDonationId}
                          <CopyButton
                            value={item.externalDonationId}
                            t={t}
                            onCopied={(msg) => onToast(msg)}
                          />
                        </td>
                        <td data-label={t('colDonor')}>
                          <strong>{item.donorName ?? t('anonymousDonor')}</strong>
                          <div className="muted mono">
                            {item.donorNik ?? item.donorEmail ?? item.donorExternalId ?? '—'}
                          </div>
                        </td>
                        <td data-label={t('colTier')}>
                          <TierTag code={item.donorTierCode} t={t} />
                        </td>
                        <td data-label={t('colSource')} className="mono">
                          {item.source}
                        </td>
                        <td data-label={t('colAmount')} className="num">
                          {rupiahFormat.format(item.amount)}
                        </td>
                        <td data-label={t('colStatus')}>
                          <span
                            className={`pill-tag ${item.status === 'confirmed' ? 'is-good' : 'is-critical'}`}
                          >
                            <span className="dot" aria-hidden="true" />
                            {item.status === 'confirmed' ? t('confirmedLabel') : t('refunded')}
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
              t={t}
              onChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
}
