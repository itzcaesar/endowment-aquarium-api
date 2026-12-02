import { useCallback, useEffect, useRef, useState } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { ACCESSORY_LABELS, relativeTime } from '../i18n';
import type { AdminCatalog, AdminFish, FishFilters, Paginated } from '../types';
import {
  ActivePill,
  ColorSwatch,
  FishGlyph,
  HungerMeter,
  Pagination,
  TierTag,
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

  const fetchFish = useCallback(async () => {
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
      setData(res);
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Failed to load fish');
      }
    } finally {
      setLoading(false);
    }
  }, [client, page, filters]);

  useEffect(() => {
    void fetchFish();
  }, [fetchFish, refreshSignal]);

  const hasCustomFilters =
    filters.search !== '' ||
    filters.tier !== '' ||
    filters.species !== '' ||
    filters.status !== 'active' ||
    filters.source !== 'all' ||
    filters.mood !== 'all';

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
        <input
          ref={searchRef}
          type="search"
          aria-label="Search fish"
          placeholder="Search name, aquarium slug, NIK or fish ID (press /)"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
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
          <p className="empty">Loading fish…</p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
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
                      <td colSpan={8} className="empty">
                        No fish match these filters.
                      </td>
                    </tr>
                  ) : (
                    data.items.map((fish) => (
                      <tr
                        key={fish.id}
                        className="clickable"
                        tabIndex={0}
                        onClick={() => onOpenFish(fish.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onOpenFish(fish.id);
                        }}
                      >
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
                            {fish.donor.nikMasked ?? fish.publicSlug}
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
