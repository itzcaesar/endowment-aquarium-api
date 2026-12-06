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
    verifying: 'Verifying…',
    showToken: 'Show token',
    hideToken: 'Hide token',
    tokenHint: 'characters (minimum 32)',
    skipToContent: 'Skip to main content',
    menu: 'Menu',
    closeNav: 'Close navigation',
    authenticated: 'Authenticated',
    adminSession: 'Admin Session',
    loading: 'Loading…',
    live: 'Live',
    paused: 'Paused',
    offline: 'Offline',
    retry: 'Retry',
    tabOverview: 'Overview',
    tabFish: 'Fish',
    tabDonors: 'Donors',
    tabDonations: 'Donations',
    tabWebhooks: 'Webhooks',
    tabAudit: 'Audit log',
    drawerFishEdit: 'Fish Inspector',
    drawerFishNew: 'New Fish',
    drawerDonorDetail: 'Donor Inspector',
    drawerSyncNik: 'Sync Donor by NIK',
    drawerWebhookDetail: 'Webhook Payload Inspector',
    drawerAuditDetail: 'Audit Entry Inspector',
    previous: 'Previous',
    next: 'Next',
    page: 'Page',
    of: 'of',
    cancel: 'Cancel',
    copy: 'Copy',
    copied: 'Copied',
    active: 'Active',
    inactive: 'Inactive',
    processed: 'Processed',
    duplicate: 'Duplicate',
    pending: 'Pending',
    failed: 'Failed',
    reset: 'Reset',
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
    loadingOverview: 'Loading overview…',
    loadingExhibition: 'Loading exhibition feed…',
    noActiveBigAquarium: 'No active fish in Big Aquarium.',
    noLookupsYet: 'No NIK logins recorded yet.',
    noWebhooksYet: 'No webhooks received yet.',
    noEventsYet: 'No game events yet.',
    statsUnavailable: 'Database statistics are unavailable right now. Showing service health only.',
    confirmed: 'confirmed',
    refunded: 'Refunded',
    refundRate: 'Refund rate',
    lookups: 'Lookups',
    found: 'Found',
    notFound: 'Not found',
    errors: 'Errors',
    successRate: 'Success rate',
    last24h: 'Last 24 hours',
    acrossAquariums: 'Across all aquariums',
    donorWallets: 'Donor wallets',
    linkedByNik: 'linked by NIK',
    failedTotal: 'failed total',
    zeroFailed: '0 failed deliveries',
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
    verifying: 'Memverifikasi…',
    showToken: 'Tampilkan token',
    hideToken: 'Sembunyikan token',
    tokenHint: 'karakter (minimal 32)',
    skipToContent: 'Lompat ke konten utama',
    menu: 'Menu',
    closeNav: 'Tutup navigasi',
    authenticated: 'Terautentikasi',
    adminSession: 'Sesi Admin',
    loading: 'Memuat…',
    live: 'Aktif',
    paused: 'Dijeda',
    offline: 'Luring',
    retry: 'Coba lagi',
    tabOverview: 'Ringkasan',
    tabFish: 'Ikan',
    tabDonors: 'Donatur',
    tabDonations: 'Donasi',
    tabWebhooks: 'Webhook',
    tabAudit: 'Audit log',
    drawerFishEdit: 'Inspektor Ikan',
    drawerFishNew: 'Ikan Baru',
    drawerDonorDetail: 'Inspektor Donatur',
    drawerSyncNik: 'Sinkron Donatur via NIK',
    drawerWebhookDetail: 'Inspektor Payload Webhook',
    drawerAuditDetail: 'Inspektor Entri Audit',
    previous: 'Sebelumnya',
    next: 'Berikutnya',
    page: 'Halaman',
    of: 'dari',
    cancel: 'Batal',
    copy: 'Salin',
    copied: 'Disalin',
    active: 'Aktif',
    inactive: 'Nonaktif',
    processed: 'Diproses',
    duplicate: 'Duplikat',
    pending: 'Menunggu',
    failed: 'Gagal',
    reset: 'Reset',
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
    loadingOverview: 'Memuat ringkasan…',
    loadingExhibition: 'Memuat pratinjau akuarium…',
    noActiveBigAquarium: 'Belum ada ikan aktif di Big Aquarium.',
    noLookupsYet: 'Belum ada login NIK tercatat.',
    noWebhooksYet: 'Belum ada webhook diterima.',
    noEventsYet: 'Belum ada event game.',
    statsUnavailable:
      'Statistik database sedang tidak tersedia. Menampilkan kesehatan layanan saja.',
    confirmed: 'terkonfirmasi',
    refunded: 'Dikembalikan',
    refundRate: 'Rasio pengembalian',
    lookups: 'Lookup',
    found: 'Ditemukan',
    notFound: 'Tidak ditemukan',
    errors: 'Error',
    successRate: 'Tingkat sukses',
    last24h: '24 jam terakhir',
    acrossAquariums: 'Lintas semua akuarium',
    donorWallets: 'Dompet donatur',
    linkedByNik: 'terhubung via NIK',
    failedTotal: 'total gagal',
    zeroFailed: '0 pengiriman gagal',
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
