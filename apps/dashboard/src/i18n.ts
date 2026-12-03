import type { Lang } from './types';

export const TIER_LABELS: Record<string, string> = {
  COMMON: 'Common',
  RARE: 'Rare',
  EPIC: 'Epic',
  LEGENDARY: 'Legendary',
};

export const NAMED_COLORS: Record<string, string> = {
  DEFAULT: 'var(--neutral)',
  OCEAN_BLUE: '#2a78d6',
  CORAL_PINK: '#e87ba4',
  GOLDEN: '#eda100',
};

export const ACCESSORY_LABELS: Record<string, string> = {
  NONE: 'None',
  TELU_CAP: 'Tel-U cap',
  GRADUATION_HAT: 'Graduation hat',
};

export const numberFormat = new Intl.NumberFormat();
export const rupiahFormat = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});
export const compactFormat = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});
export const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});
export const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function compactRupiah(value: number): string {
  if (value >= 1_000_000_000) return `Rp ${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `Rp ${(value / 1_000_000).toFixed(1)}M`;
  return rupiahFormat.format(value);
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return `${Math.max(seconds, 0)}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)}h ago`;
  return dateTimeFormat.format(new Date(iso));
}

export function formatDuration(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function describeChanges(changes: Record<string, unknown> | null | undefined): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(changes ?? {})) {
    if (key === 'after') {
      parts.push('created');
      continue;
    }
    if (value && typeof value === 'object' && 'from' in value && 'to' in value) {
      const record = value as { from: unknown; to: unknown };
      const fmt = (v: unknown) =>
        Array.isArray(v) ? `[${v.join(', ')}]` : v === null ? '—' : String(v);
      parts.push(`${key}: ${fmt(record.from)} → ${fmt(record.to)}`);
    } else {
      parts.push(`${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`);
    }
  }
  return parts.length ? parts.join(' · ') : 'no field changes';
}

export const STRINGS: Record<Lang, Record<string, string>> = {
  en: {
    brandTitle: 'Endowment Aquarium',
    brandSub: 'Endowment API → Game API → Unity WebGL',
    apiDocs: 'API Docs',
    autoRefresh: 'Auto 30s',
    refresh: 'Refresh',
    signOut: 'Sign out',
    gateTitle: 'Operations Console',
    gateDesc: 'Enter the admin dashboard token. Session is kept only for this browser tab.',
    adminTokenLabel: 'Admin token',
    operatorNameLabel: 'Operator name (optional)',
    operatorNameHint: 'Recorded beside your IP in the audit log.',
    openDashboard: 'Open dashboard',
    tabOverview: 'Overview',
    tabFish: 'Fish',
    tabDonors: 'Donors',
    tabDonations: 'Donations',
    tabWebhooks: 'Webhooks',
    tabAudit: 'Audit log',
    serviceHealth: 'Service health',
    atAGlance: 'At a glance',
    gameActivity: 'Game activity',
    gameActivitySub: 'Game events per hour, last 24 hours',
    activeFishByTier: 'Active fish by tier',
    activeFishByTierSub: 'Click any bar to filter fish by tier',
    bigAquariumTitle: 'Big Aquarium exhibition preview',
    reloadPreview: 'Reload preview',
    endowmentLookups: 'Endowment lookups',
    endowmentLookupsSub: 'Server-to-server NIK lookups (kept 90 days)',
    webhookPipeline: 'Webhook pipeline',
    webhookPipelineSub: 'Signed donation webhooks by state — click to inspect',
    inspectAll: 'Inspect all',
    donationsRecorded: 'Donations recorded from webhooks',
    recentGameEvents: 'Recent game events',
    recentGameEventsSub: 'Latest 12 events across all aquariums — click a slug to inspect fish',
    showTable: 'Show table',
    hideTable: 'Hide table',
    close: 'Close',
    healthy: 'Healthy',
    degraded: 'Degraded',
    failing: 'Failing',
    noTraffic: 'No traffic yet',
    mockEnv: 'Mock Endowment',
    prodEnv: 'Production',
    themeDark: 'Dark',
    themeLight: 'Light',
    kpiEndowment: 'Total Endowment',
    kpiDonors: 'Donors',
    kpiNikSyncs: 'NIK syncs, 24h',
    kpiActiveFish: 'Active fish',
    kpiWebhooks: 'Webhooks, 24h',
    kpiPoints: 'Points balance',
    updated: 'Updated',
  },
  id: {
    brandTitle: 'Endowment Aquarium',
    brandSub: 'Endowment API → Game API → Unity WebGL',
    apiDocs: 'Dokumen API',
    autoRefresh: 'Otomatis 30d',
    refresh: 'Muat ulang',
    signOut: 'Keluar',
    gateTitle: 'Konsol Operasional',
    gateDesc: 'Masukkan token admin dashboard. Sesi hanya disimpan selama tab ini terbuka.',
    adminTokenLabel: 'Token admin',
    operatorNameLabel: 'Nama operator (opsional)',
    operatorNameHint: 'Dicatat bersama IP Anda di audit log.',
    openDashboard: 'Buka dashboard',
    tabOverview: 'Ringkasan',
    tabFish: 'Ikan',
    tabDonors: 'Donatur',
    tabDonations: 'Donasi',
    tabWebhooks: 'Webhook',
    tabAudit: 'Audit log',
    serviceHealth: 'Kesehatan layanan',
    atAGlance: 'Ringkasan metrik',
    gameActivity: 'Aktivitas game',
    gameActivitySub: 'Event game per jam dalam 24 jam terakhir',
    activeFishByTier: 'Ikan aktif per tier',
    activeFishByTierSub: 'Klik batang untuk memfilter daftar ikan',
    bigAquariumTitle: 'Pratinjau Big Aquarium',
    reloadPreview: 'Muat ulang',
    endowmentLookups: 'Lookup Endowment',
    endowmentLookupsSub: 'Pencarian NIK server-to-server (disimpan 90 hari)',
    webhookPipeline: 'Pipeline webhook',
    webhookPipelineSub: 'Webhook donasi berdasarkan status — klik untuk inspeksi',
    inspectAll: 'Lihat semua',
    donationsRecorded: 'Donasi tercatat dari webhook',
    recentGameEvents: 'Event game terbaru',
    recentGameEventsSub: '12 event terakhir lintas akuarium — klik slug untuk lihat ikan',
    showTable: 'Lihat tabel',
    hideTable: 'Tutup tabel',
    close: 'Tutup',
    healthy: 'Sehat',
    degraded: 'Menurun',
    failing: 'Bermasalah',
    noTraffic: 'Belum ada trafik',
    mockEnv: 'Mock Endowment',
    prodEnv: 'Produksi',
    themeDark: 'Gelap',
    themeLight: 'Terang',
    kpiEndowment: 'Total Wakaf',
    kpiDonors: 'Donatur',
    kpiNikSyncs: 'Sinkron NIK, 24j',
    kpiActiveFish: 'Ikan aktif',
    kpiWebhooks: 'Webhook, 24j',
    kpiPoints: 'Saldo poin',
    updated: 'Diperbarui',
  },
};
