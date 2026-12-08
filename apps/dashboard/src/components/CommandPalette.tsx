import { useEffect, useMemo, useRef, useState } from 'react';

import { buildQuery, type AdminClient, type CsvExportKind } from '../api';
import { TIER_LABELS } from '../i18n';
import type { AdminDonor, AdminFish, Paginated, TabId } from '../types';
import {
  AppleEmoji,
  DownloadIcon,
  MoonIcon,
  NavIcon,
  RefreshIcon,
  SearchIcon,
  SunIcon,
  speciesEmojiCode,
} from './UiPrimitives';

interface PaletteItem {
  id: string;
  section: 'nav' | 'actions' | 'donors' | 'fish';
  label: string;
  hint?: string;
  emoji?: string;
  tabIcon?: TabId;
  actionIcon?: 'refresh' | 'theme' | 'export' | 'search';
  run: () => void;
}

export function CommandPalette({
  open,
  client,
  theme,
  isMock,
  t,
  onClose,
  onNavigate,
  onOpenFish,
  onOpenDonor,
  onNewFish,
  onSyncNik,
  onOpenCatalog,
  onOpenLiveFeed,
  onOpenSimulator,
  onToggleTheme,
  onToggleLang,
  onRefresh,
  onExportCsv,
}: {
  open: boolean;
  client: AdminClient;
  theme: 'light' | 'dark';
  isMock?: boolean;
  t: (key: string) => string;
  onClose: () => void;
  onNavigate: (tab: TabId) => void;
  onOpenFish: (fishId: string) => void;
  onOpenDonor: (donorId: string) => void;
  onNewFish: () => void;
  onSyncNik: () => void;
  onOpenCatalog?: () => void;
  onOpenLiveFeed?: () => void;
  onOpenSimulator?: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onRefresh: () => void;
  onExportCsv: (kind: CsvExportKind) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [donorHits, setDonorHits] = useState<AdminDonor[]>([]);
  const [fishHits, setFishHits] = useState<AdminFish[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDonorHits([]);
      setFishHits([]);
      setActiveIndex(0);
      return;
    }
    const raf = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = query.trim();
    if (term.length < 2) {
      setDonorHits([]);
      setFishHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const [donors, fish] = await Promise.all([
          client.request<Paginated<AdminDonor>>(
            'GET',
            `/donors${buildQuery({ search: term, pageSize: 4 })}`,
          ),
          client.request<Paginated<AdminFish>>(
            'GET',
            `/fish${buildQuery({ search: term, status: 'all', pageSize: 4 })}`,
          ),
        ]);
        if (!cancelled) {
          setDonorHits(donors.items);
          setFishHits(fish.items);
        }
      } catch {
        if (!cancelled) {
          setDonorHits([]);
          setFishHits([]);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, client]);

  const staticItems = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const base: PaletteItem[] = [
      {
        id: 'nav-overview',
        section: 'nav',
        label: t('tabOverview'),
        tabIcon: 'overview',
        run: () => onNavigate('overview'),
      },
      {
        id: 'nav-fish',
        section: 'nav',
        label: t('tabFish'),
        tabIcon: 'fish',
        run: () => onNavigate('fish'),
      },
      {
        id: 'nav-donors',
        section: 'nav',
        label: t('tabDonors'),
        tabIcon: 'donors',
        run: () => onNavigate('donors'),
      },
      {
        id: 'nav-donations',
        section: 'nav',
        label: t('tabDonations'),
        tabIcon: 'donations',
        run: () => onNavigate('donations'),
      },
      {
        id: 'nav-webhooks',
        section: 'nav',
        label: t('tabWebhooks'),
        tabIcon: 'webhooks',
        run: () => onNavigate('webhooks'),
      },
      {
        id: 'nav-audit',
        section: 'nav',
        label: t('tabAudit'),
        tabIcon: 'audit',
        run: () => onNavigate('audit'),
      },
      { id: 'act-new-fish', section: 'actions', label: t('newFish'), emoji: '🐟', run: onNewFish },
      { id: 'act-sync-nik', section: 'actions', label: t('syncNik'), emoji: '🪪', run: onSyncNik },
      ...(onOpenLiveFeed
        ? [
            {
              id: 'act-live-feed',
              section: 'actions' as const,
              label: t('drawerLiveFeed'),
              emoji: '📡',
              run: onOpenLiveFeed,
            },
          ]
        : []),
      ...(onOpenCatalog
        ? [
            {
              id: 'act-catalog',
              section: 'actions' as const,
              label: t('drawerCatalog'),
              emoji: '📚',
              run: onOpenCatalog,
            },
          ]
        : []),
      ...(isMock && onOpenSimulator
        ? [
            {
              id: 'act-simulator',
              section: 'actions' as const,
              label: t('drawerSimulator'),
              emoji: '⚡',
              run: onOpenSimulator,
            },
          ]
        : []),
      {
        id: 'act-refresh',
        section: 'actions',
        label: t('quickRefresh'),
        actionIcon: 'refresh',
        run: onRefresh,
      },
      {
        id: 'act-theme',
        section: 'actions',
        label: t('quickToggleTheme'),
        actionIcon: 'theme',
        run: onToggleTheme,
      },
      {
        id: 'act-lang',
        section: 'actions',
        label: t('quickToggleLang'),
        emoji: '🌐',
        run: onToggleLang,
      },
      {
        id: 'act-csv-fish',
        section: 'actions',
        label: t('quickExportFish'),
        actionIcon: 'export',
        run: () => onExportCsv('fish.csv'),
      },
      {
        id: 'act-csv-donors',
        section: 'actions',
        label: t('quickExportDonors'),
        actionIcon: 'export',
        run: () => onExportCsv('donors.csv'),
      },
      {
        id: 'act-csv-donations',
        section: 'actions',
        label: t('quickExportDonations'),
        actionIcon: 'export',
        run: () => onExportCsv('donations.csv'),
      },
      {
        id: 'act-docs',
        section: 'actions',
        label: t('quickOpenDocs'),
        hint: '/docs/',
        emoji: '📖',
        run: () => window.open('/docs/', '_blank', 'noopener,noreferrer'),
      },
    ];
    if (!q) return base;
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || (item.hint?.toLowerCase().includes(q) ?? false),
    );
  }, [
    query,
    t,
    isMock,
    onNavigate,
    onNewFish,
    onSyncNik,
    onOpenCatalog,
    onOpenLiveFeed,
    onOpenSimulator,
    onRefresh,
    onToggleTheme,
    onToggleLang,
    onExportCsv,
  ]);

  const items = useMemo<PaletteItem[]>(() => {
    const donorItems: PaletteItem[] = donorHits.map((d) => ({
      id: `donor-${d.id}`,
      section: 'donors',
      label: d.name ?? t('anonymousDonor'),
      hint: [d.nik ?? d.publicSlug, d.tierCode ? TIER_LABELS[d.tierCode] : null]
        .filter(Boolean)
        .join(' · '),
      tabIcon: 'donors',
      run: () => onOpenDonor(d.id),
    }));
    const fishItems: PaletteItem[] = fishHits.map((f) => ({
      id: `fish-${f.id}`,
      section: 'fish',
      label: `${f.displayName ?? f.species.name} (${f.id.slice(0, 8)})`,
      hint: [f.donor.name ?? f.publicSlug, TIER_LABELS[f.tierCode] ?? f.tierCode]
        .filter(Boolean)
        .join(' · '),
      emoji: speciesEmojiCode(f.species.code),
      run: () => onOpenFish(f.id),
    }));
    return [...donorItems, ...fishItems, ...staticItems];
  }, [donorHits, fishHits, staticItems, t, onOpenDonor, onOpenFish]);

  useEffect(() => {
    setActiveIndex(0);
  }, [items.length, query]);

  if (!open) return null;

  function triggerItem(item: PaletteItem) {
    onClose();
    item.run();
  }

  const sections: Array<{ key: PaletteItem['section']; title: string }> = [
    { key: 'donors', title: t('quickDonorsHeading') },
    { key: 'fish', title: t('quickFishHeading') },
    { key: 'nav', title: t('quickNavHeading') },
    { key: 'actions', title: t('quickActionsHeading') },
  ];

  return (
    <div
      className="palette-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="palette-dialog liquid-glass-surface"
        role="dialog"
        aria-modal="true"
        aria-label={t('quickOpenTitle')}
      >
        <div className="palette-search-row">
          <SearchIcon className="palette-search-icon" />
          <input
            ref={inputRef}
            type="search"
            className="palette-input"
            placeholder={t('quickSearchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  items.length ? (prev - 1 + items.length) % items.length : 0,
                );
              } else if (e.key === 'Enter' && items[activeIndex]) {
                e.preventDefault();
                triggerItem(items[activeIndex]);
              }
            }}
          />
          {searching && <span className="palette-spinner" aria-hidden="true" />}
          <kbd className="kbd">Esc</kbd>
        </div>

        <div className="palette-results" role="listbox" aria-label={t('quickOpenTitle')}>
          {items.length === 0 ? (
            <p className="palette-empty">{t('quickEmpty')}</p>
          ) : (
            sections.map((section) => {
              const sectionItems = items.filter((i) => i.section === section.key);
              if (sectionItems.length === 0) return null;
              return (
                <div key={section.key} className="palette-group">
                  <div className="palette-group-title">{section.title}</div>
                  {sectionItems.map((item) => {
                    const idx = items.indexOf(item);
                    const isSelected = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`palette-item ${isSelected ? 'is-active' : ''}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => triggerItem(item)}
                      >
                        <span className="palette-item-left">
                          {item.tabIcon && (
                            <NavIcon tab={item.tabIcon} className="palette-item-icon" />
                          )}
                          {item.emoji && <AppleEmoji code={item.emoji} size={16} />}
                          {item.actionIcon === 'refresh' && <RefreshIcon />}
                          {item.actionIcon === 'theme' &&
                            (theme === 'dark' ? <SunIcon /> : <MoonIcon />)}
                          {item.actionIcon === 'export' && <DownloadIcon />}
                          <span className="palette-item-label">{item.label}</span>
                        </span>
                        {item.hint && <span className="palette-item-hint mono">{item.hint}</span>}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <footer className="palette-footer">
          <span>{t('quickShortcutsHint')}</span>
        </footer>
      </div>
    </div>
  );
}
