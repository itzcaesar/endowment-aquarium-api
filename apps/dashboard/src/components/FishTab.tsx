import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { ACCESSORY_LABELS, relativeTime } from '../i18n';
import type { AdminCatalog, AdminFish, FishFilters, Paginated } from '../types';
import {
  ActivePill,
  ColorSwatch,
  ConfirmButton,
  CopyButton,
  FishGlyph,
  HungerMeter,
  Pagination,
  SearchIcon,
  TableSkeleton,
  TierTag,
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
  refreshSignal,
  onChangeFilters,
  onOpenFish,
  onNewFish,
  onToast,
}: {
  client: AdminClient;
  catalog: AdminCatalog | null;
  filters: FishFilters;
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
          <h3>Fish</h3>
          <p className="muted">
            Every fish across all aquariums. Click a row to edit, customize, or feed.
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
                await client.downloadCsv('fish.csv');
                onToast('Export downloaded (recorded in audit log)');
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Export failed', 'critical');
              } finally {
                setExporting(false);
              }
            }}
          >
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button type="button" className="small" onClick={onNewFish}>
            New fish
          </button>
        </div>
      </header>

      <div className="filters">
        <div className="search-field">
          <SearchIcon className="search-icon" />
          <input
            ref={searchRef}
            type="search"
            aria-label="Search fish"
            placeholder="Search name, NIK, email, slug or fish ID"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <kbd className="kbd" aria-hidden="true">
            /
          </kbd>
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
          aria-label="Species"
          value={filters.species}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, species: e.target.value });
          }}
        >
          <option value="">All species</option>
          {(catalog?.species ?? []).map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          value={filters.status}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, status: e.target.value as FishFilters['status'] });
          }}
        >
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="all">All statuses</option>
        </select>
        <select
          aria-label="Source"
          value={filters.source}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, source: e.target.value as FishFilters['source'] });
          }}
        >
          <option value="all">All sources</option>
          <option value="endowment_sync">NIK sync</option>
          <option value="donation">Donation webhook</option>
          <option value="admin">Admin created</option>
        </select>
        <select
          aria-label="Hunger mood"
          value={filters.mood}
          onChange={(e) => {
            setPage(1);
            onChangeFilters({ ...filters, mood: e.target.value as FishFilters['mood'] });
          }}
        >
          <option value="all">All hunger</option>
          <option value="hungry">Hungry (&lt;30%)</option>
          <option value="neutral">Neutral (30–69%)</option>
          <option value="happy">Happy (70%+)</option>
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

      {selectedIds.size > 0 && (
        <div className="batch-bar" role="region" aria-label="Bulk fish actions">
          <div className="batch-bar-left">
            <span>{selectedIds.size} selected</span>
            <button
              type="button"
              className="ghost small"
              disabled={batchBusy}
              onClick={() => setSelectedIds(new Set())}
            >
              Clear
            </button>
          </div>
          <div className="batch-bar-actions">
            <input
              type="text"
              className="batch-reason"
              aria-label="Bulk action reason"
              maxLength={500}
              placeholder="Optional audit reason"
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
              Feed to 100%
            </button>
            <button
              type="button"
              className="secondary small"
              disabled={batchBusy}
              onClick={() => void runBatch('activate')}
            >
              Activate
            </button>
            <ConfirmButton
              label="Deactivate"
              confirmLabel="Confirm deactivate"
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
                    <th scope="col" className="check-col">
                      <input
                        type="checkbox"
                        aria-label="Select all visible fish"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                      />
                    </th>
                    <th scope="col">Fish</th>
                    <th scope="col">Species</th>
                    <th scope="col">Tier</th>
                    <th scope="col">Owner</th>
                    <th scope="col">Appearance</th>
                    <th scope="col">Hunger</th>
                    <th scope="col">Status</th>
                    <th scope="col">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="empty">
                        No fish match these filters.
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
                        <td className="check-col" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${fish.displayName ?? fish.species.name}`}
                            checked={selectedIds.has(fish.id)}
                            onChange={() => toggleRow(fish.id)}
                          />
                        </td>
                        <td>
                          <strong>{fish.displayName ?? fish.species.name}</strong>
                          <div className="muted mono">{fish.id.slice(0, 8)}</div>
                        </td>
                        <td>{fish.species.name}</td>
                        <td>
                          <TierTag code={fish.tierCode} />
                        </td>
                        <td>
                          <div>{fish.donor.name ?? 'Anonymous donor'}</div>
                          <div className="muted mono">
                            {fish.donor.nik ?? fish.publicSlug}
                            {(fish.donor.nik ?? fish.publicSlug) && (
                              <CopyButton
                                value={fish.donor.nik ?? fish.publicSlug}
                                onCopied={(msg) => onToast(msg)}
                              />
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="pill">
                            <FishGlyph colorCode={fish.colorCode} />
                            <ColorSwatch code={fish.colorCode} />
                          </span>
                          <div className="muted mono">
                            {ACCESSORY_LABELS[fish.accessoryCode] ?? fish.accessoryCode}
                          </div>
                        </td>
                        <td>
                          <HungerMeter value={fish.hunger} />
                        </td>
                        <td>
                          <ActivePill active={fish.isActive} />
                        </td>
                        <td>{relativeTime(fish.createdAt)}</td>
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
