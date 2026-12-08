import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { ACCESSORY_LABELS, relativeTime } from '../i18n';
import type { AdminCatalog, AdminFish, FishFilters, Lang, Paginated } from '../types';
import {
  ActivePill,
  AppleEmoji,
  BoltIcon,
  CheckIcon,
  ColorSwatch,
  ConfirmButton,
  CopyButton,
  DownloadIcon,
  HungerMeter,
  NavIcon,
  Pagination,
  PlusIcon,
  SearchIcon,
  TableSkeleton,
  TierTag,
  accessoryEmojiCode,
  speciesEmojiCode,
  useSlashFocus,
} from './UiPrimitives';

const DEFAULT_FILTERS: FishFilters = {
  search: '',
  tier: '',
  species: '',
  status: 'active',
  source: 'all',
  mood: 'all',
};

export function FishTab({
  client,
  catalog,
  filters,
  lang,
  t,
  refreshSignal,
  onChangeFilters,
  onOpenFish,
  onNewFish,
  onToast,
}: {
  client: AdminClient;
  catalog: AdminCatalog | null;
  filters: FishFilters;
  lang: Lang;
  t: (key: string) => string;
  refreshSignal: number;
  onChangeFilters: (next: FishFilters) => void;
  onOpenFish: (fishId: string) => void;
  onNewFish: () => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(filters.search);
  const [data, setData] = useState<Paginated<AdminFish> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchReason, setBatchReason] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const reqSeqRef = useRef(0);

  useSlashFocus(searchRef);

  useEffect(() => {
    setSearchInput(filters.search);
    setPage(1);
    setSelectedIds(new Set());
  }, [filters]);

  useEffect(() => {
    const handle = setTimeout(() => {
      if (searchInput.trim() !== filters.search) {
        onChangeFilters({ ...filters, search: searchInput.trim() });
      }
    }, 240);
    return () => clearTimeout(handle);
  }, [searchInput, filters, onChangeFilters]);

  const fetchFish = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await client.request<Paginated<AdminFish>>(
        'GET',
        `/fish${buildQuery({
          page,
          pageSize: 20,
          search: filters.search,
          tier: filters.tier,
          species: filters.species,
          status: filters.status,
          source: filters.source,
          mood: filters.mood,
        })}`,
      );
      if (seq !== reqSeqRef.current) return;
      setData(res);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load fish');
      }
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [client, page, filters]);

  useEffect(() => {
    void fetchFish();
  }, [fetchFish, refreshSignal]);

  const visibleIds = (data?.items ?? []).map((f) => f.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }

  async function runBatch(action: 'feed' | 'activate' | 'deactivate') {
    const fishIds = [...selectedIds];
    if (fishIds.length === 0) return;
    setBatchBusy(true);
    try {
      const res = await client.request<{ updatedCount: number }>('POST', '/fish/batch', {
        action,
        fishIds,
        reason: batchReason.trim() || undefined,
      });
      const verb =
        action === 'feed' ? 'Fed' : action === 'activate' ? 'Reactivated' : 'Deactivated';
      onToast(`${verb} ${res.updatedCount} fish`);
      setSelectedIds(new Set());
      setBatchReason('');
      await fetchFish();
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        onToast(err instanceof Error ? err.message : 'Batch action failed', 'critical');
      }
    } finally {
      setBatchBusy(false);
    }
  }

  const activeFilterCount =
    (filters.search !== '' ? 1 : 0) +
    (filters.tier !== '' ? 1 : 0) +
    (filters.species !== '' ? 1 : 0) +
    (filters.status !== 'active' ? 1 : 0) +
    (filters.source !== 'all' ? 1 : 0) +
    (filters.mood !== 'all' ? 1 : 0);

  return (
    <div className="card">
      <header className="card-head">
        <div>
          <h3 className="card-title-row">
            <NavIcon tab="fish" className="card-title-icon" />
            <span>{t('fishTitle')}</span>
          </h3>
          <p className="muted">{t('fishSub')}</p>
        </div>
        <div className="actions">
          {filters.mood === 'hungry' && data && data.items.length > 0 && (
            <button
              type="button"
              className="secondary small"
              disabled={batchBusy}
              onClick={async () => {
                setBatchBusy(true);
                try {
                  const res = await client.request<{ updatedCount: number }>(
                    'POST',
                    '/fish/batch',
                    {
                      action: 'feed',
                      fishIds: data.items.map((f) => f.id),
                      reason: 'Feed hungry fish from filtered view',
                    },
                  );
                  onToast(`Fed ${res.updatedCount} hungry fish`);
                  await fetchFish();
                } catch (err) {
                  if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
                    onToast(err instanceof Error ? err.message : 'Feed failed', 'critical');
                  }
                } finally {
                  setBatchBusy(false);
                }
              }}
            >
              {t('hungryFeedAll')} ({data.items.length})
            </button>
          )}
          <button
            type="button"
            className="ghost small"
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await client.downloadCsv('fish.csv');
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
          <button type="button" className="small" onClick={onNewFish}>
            <PlusIcon />
            <span>{t('newFish')}</span>
          </button>
        </div>
      </header>

      <div className="filters">
        <div className="search-field">
          <SearchIcon className="search-icon" />
          <input
            ref={searchRef}
            type="search"
            aria-label={t('fishTitle')}
            placeholder={t('fishSearchPlaceholder')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <kbd className="kbd" aria-hidden="true">
            /
          </kbd>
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
          aria-label={t('colSpecies')}
          value={filters.species}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, species: e.target.value });
          }}
        >
          <option value="">{t('allSpecies')}</option>
          {(catalog?.species ?? []).map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t('colStatus')}
          value={filters.status}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, status: e.target.value as FishFilters['status'] });
          }}
        >
          <option value="active">{t('active')}</option>
          <option value="inactive">{t('inactive')}</option>
          <option value="all">{t('allStatuses')}</option>
        </select>
        <select
          aria-label={t('colSource')}
          value={filters.source}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, source: e.target.value as FishFilters['source'] });
          }}
        >
          <option value="all">{t('allSources')}</option>
          <option value="endowment_sync">{t('sourceNikSync')}</option>
          <option value="donation">{t('sourceWebhook')}</option>
          <option value="admin">{t('sourceAdmin')}</option>
        </select>
        <select
          aria-label={t('colHunger')}
          value={filters.mood}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, mood: e.target.value as FishFilters['mood'] });
          }}
        >
          <option value="all">{t('allHunger')}</option>
          <option value="hungry">{t('moodHungry')}</option>
          <option value="neutral">{t('moodNeutral')}</option>
          <option value="happy">{t('moodHappy')}</option>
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

      {selectedIds.size > 0 && (
        <div className="batch-bar" role="region" aria-label="Bulk fish actions">
          <div className="batch-bar-left">
            <span>
              {selectedIds.size} {t('selectedCount')}
            </span>
            <button
              type="button"
              className="ghost small"
              disabled={batchBusy}
              onClick={() => setSelectedIds(new Set())}
            >
              {t('clear')}
            </button>
          </div>
          <div className="batch-bar-actions">
            <input
              type="text"
              className="batch-reason"
              aria-label={t('bulkReasonPlaceholder')}
              maxLength={500}
              placeholder={t('bulkReasonPlaceholder')}
              value={batchReason}
              disabled={batchBusy}
              onChange={(e) => setBatchReason(e.target.value)}
            />
            <button
              type="button"
              className="small"
              disabled={batchBusy}
              onClick={() => void runBatch('feed')}
            >
              <BoltIcon />
              <span>{t('feedTo100')}</span>
            </button>
            <button
              type="button"
              className="secondary small"
              disabled={batchBusy}
              onClick={() => void runBatch('activate')}
            >
              <CheckIcon />
              <span>{t('activate')}</span>
            </button>
            <ConfirmButton
              label={t('deactivate')}
              confirmLabel={t('confirmDeactivate')}
              t={t}
              onConfirm={() => runBatch('deactivate')}
            />
          </div>
        </div>
      )}

      <div className={`results ${loading ? 'loading' : ''}`} aria-live="polite" aria-busy={loading}>
        {loading && data && <div className="table-progress" aria-hidden="true" />}
        {error ? (
          <div className="error-state" role="alert">
            <p className="error">{error}</p>
            <button type="button" className="secondary small" onClick={() => void fetchFish()}>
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
                    <th scope="col" className="check-col">
                      <input
                        type="checkbox"
                        aria-label="Select all visible fish"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                      />
                    </th>
                    <th scope="col">{t('colFish')}</th>
                    <th scope="col">{t('colSpecies')}</th>
                    <th scope="col">{t('colTier')}</th>
                    <th scope="col">{t('colOwner')}</th>
                    <th scope="col">{t('colAppearance')}</th>
                    <th scope="col">{t('colHunger')}</th>
                    <th scope="col">{t('colStatus')}</th>
                    <th scope="col">{t('colCreated')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="empty">
                        {t('noFishMatch')}
                      </td>
                    </tr>
                  ) : (
                    data.items.map((fish) => (
                      <tr
                        key={fish.id}
                        className="clickable"
                        tabIndex={0}
                        onClick={() => {
                          if (window.getSelection()?.toString().trim()) return;
                          onOpenFish(fish.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenFish(fish.id);
                          }
                        }}
                      >
                        <td
                          className="check-col"
                          data-label="Select"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select ${fish.displayName ?? fish.species.name}`}
                            checked={selectedIds.has(fish.id)}
                            onChange={() => toggleRow(fish.id)}
                          />
                        </td>
                        <td data-label={t('colFish')}>
                          <strong>{fish.displayName ?? fish.species.name}</strong>
                          <div className="muted mono">{fish.id.slice(0, 8)}</div>
                        </td>
                        <td data-label={t('colSpecies')}>
                          <span className="pill">
                            <AppleEmoji code={speciesEmojiCode(fish.species.code)} size={15} />
                            <span>{fish.species.name}</span>
                          </span>
                        </td>
                        <td data-label={t('colTier')}>
                          <TierTag code={fish.tierCode} t={t} />
                        </td>
                        <td data-label={t('colOwner')}>
                          <div>{fish.donor.name ?? t('anonymousDonor')}</div>
                          <div className="muted mono">
                            {fish.donor.nik ?? fish.publicSlug}
                            {(fish.donor.nik ?? fish.publicSlug) && (
                              <CopyButton
                                value={fish.donor.nik ?? fish.publicSlug}
                                t={t}
                                onCopied={(msg) => onToast(msg)}
                              />
                            )}
                          </div>
                        </td>
                        <td data-label={t('colAppearance')}>
                          <div className="appearance-stack">
                            <ColorSwatch code={fish.colorCode} />
                            <div className="muted mono pill">
                              {accessoryEmojiCode(fish.accessoryCode) && (
                                <AppleEmoji
                                  code={accessoryEmojiCode(fish.accessoryCode)!}
                                  size={14}
                                />
                              )}
                              <span>
                                {ACCESSORY_LABELS[fish.accessoryCode] ?? fish.accessoryCode}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td data-label={t('colHunger')}>
                          <HungerMeter value={fish.hunger} />
                        </td>
                        <td data-label={t('colStatus')}>
                          <ActivePill active={fish.isActive} t={t} />
                        </td>
                        <td data-label={t('colCreated')}>{relativeTime(fish.createdAt, lang)}</td>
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
