export type TierCode = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
export type HealthStatus = 'good' | 'warning' | 'critical' | 'unknown';
export type Lang = 'en' | 'id';
export type Theme = 'light' | 'dark';
export type TabId = 'overview' | 'fish' | 'donors' | 'donations' | 'webhooks' | 'audit';
export type StatsWindow = '24h' | '7d' | '30d';
export type StreamStatus = 'live' | 'connecting' | 'off';

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface LookupRecord {
  at: string;
  outcome: 'ok' | 'not_found' | 'error';
  code: string | null;
  latencyMs: number;
}

export interface DashboardStatsResponse {
  generatedAt: string;
  uptimeSeconds: number;
  service: { name: string; apiVersion: string; node: string };
  environment?: { isMockEndowment: boolean };
  database: { status: HealthStatus; queryMs: number };
  endowment: {
    status: HealthStatus;
    host: string;
    totals: { ok: number; notFound: number; error: number };
    window: number;
    p50Ms: number | null;
    p95Ms: number | null;
    lastError: { code: string; at: string } | null;
    recent: LookupRecord[];
  };
  stats: {
    donors: { total: number; nikSynced: number; syncedLast24h: number };
    fishByTier: Array<{ tierCode: TierCode; count: number }>;
    donations: { confirmed: number; refunded: number };
    webhooks: {
      received: number;
      processed: number;
      duplicate: number;
      failed: number;
      last24h: number;
    };
    inventoryPoints: number;
    totalDonationIdr: number;
    hungryFishCount?: number;
    topDonors?: Array<{
      id: string;
      name: string | null;
      tierCode: TierCode | null;
      totalDonation: number;
      points: number;
      activeFish: number;
    }>;
    topPointEarners?: Array<{
      id: string;
      name: string | null;
      tierCode: TierCode | null;
      totalDonation: number;
      points: number;
    }>;
    activityWindow?: StatsWindow;
    hourlyEvents: Array<{ hour: string; count: number }>;
    recentEvents: Array<{
      id: number;
      eventType: string;
      tierCode: string | null;
      publicSlug: string;
      createdAt: string;
    }>;
  } | null;
}

export interface BigAquariumFish {
  id: string;
  speciesCode: string;
  assetCode: string;
  tierCode: TierCode;
  donorDisplayName: string;
  appearance: { colorCode: string; accessoryCode: string };
}

export interface BigAquariumResponse {
  mode: 'EXHIBITION';
  refreshAfterSeconds: number;
  syncCursor: number;
  fish: BigAquariumFish[];
}

export interface AdminCatalog {
  tiers: Array<{ code: TierCode; name: string; minAmount: number; maxAmount: number | null }>;
  species: Array<{
    code: string;
    name: string;
    defaultTierCode: TierCode;
    assetCode: string;
    active: boolean;
  }>;
  colorCodes: string[];
  accessoryCodes: string[];
  accessoryPrices?: Record<string, number>;
  minCustomAccessoryCost?: number;
}

export interface AdminFish {
  id: string;
  aquariumId: string;
  publicSlug: string;
  donationId: string | null;
  donor: {
    id: string;
    name: string | null;
    nik: string | null;
    email: string | null;
    externalId: string | null;
  };
  tierCode: TierCode;
  species: { code: string; name: string };
  assetCode: string;
  displayName: string | null;
  colorCode: string;
  accessoryCode: string;
  hunger: number;
  mood: 'happy' | 'neutral' | 'hungry';
  lastFedAt: string | null;
  isActive: boolean;
  deactivatedReason: string | null;
  source: string;
  sourceCode: string;
  createdAt: string;
  updatedAt: string;
}

export interface FishHistoryItem {
  kind: 'game' | 'game-event' | 'admin';
  type: string;
  details: Record<string, unknown>;
  reason?: string | null;
  at: string;
}

export interface AdminDonor {
  id: string;
  externalId: string | null;
  name: string | null;
  nik: string | null;
  email: string | null;
  source: 'nik' | 'webhook';
  showNamePublicly: boolean;
  totalDonation: number;
  tierCode: TierCode | null;
  aquariumId: string | null;
  publicSlug: string | null;
  aquariumName: string | null;
  activeFish: number;
  points: number;
  donationPointsGranted: number;
  ownedAccessories: string[];
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminDonorDetail {
  id: string;
  externalId: string | null;
  name: string | null;
  nik: string | null;
  email: string | null;
  source: 'nik' | 'webhook';
  canResync: boolean;
  showNamePublicly: boolean;
  totalDonation: number;
  tierCode: TierCode | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
  aquarium: { id: string; publicSlug: string; name: string | null } | null;
  inventory: { points: number; donationPointsGranted: number; ownedAccessories: string[] };
  fish: AdminFish[];
  donations: Array<{
    id: string;
    externalDonationId: string;
    source: string;
    amount: number;
    currency: string;
    status: string;
    donatedAt: string;
  }>;
}

export interface AdminWebhook {
  id: string;
  source: string;
  externalEventId: string;
  eventType: string;
  signatureValid: boolean;
  status: 'processed' | 'duplicate' | 'received' | 'failed';
  processingAttempts: number;
  errorMessage: string | null;
  donationId: string | null;
  amount: number | null;
  currency: string | null;
  payload: Record<string, unknown>;
  receivedAt: string;
  processedAt: string | null;
}

export interface AdminDonation {
  id: string;
  donorId: string;
  donorExternalId: string | null;
  donorNik: string | null;
  donorName: string | null;
  donorEmail: string | null;
  donorTierCode: TierCode | null;
  webhookEventId: string | null;
  source: string;
  externalDonationId: string;
  amount: number;
  currency: string;
  status: 'confirmed' | 'refunded';
  donatedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEntry {
  id: number;
  action: string;
  targetType: 'fish' | 'donor' | 'inventory' | 'webhook' | 'export';
  targetId: string;
  changes: Record<string, unknown>;
  reason: string | null;
  actorIp: string | null;
  createdAt: string;
}

export interface LiveEventEntry {
  id: string;
  type: string;
  reason?: string;
  at: string;
  kind: 'alert' | 'mutation' | 'system';
}

export interface FishFilters {
  search: string;
  tier: string;
  species: string;
  status: 'active' | 'inactive' | 'all';
  source: 'all' | 'endowment_sync' | 'donation' | 'admin';
  mood: 'all' | 'hungry' | 'neutral' | 'happy';
}

export interface DonorFilters {
  search: string;
  tier: string;
  source: 'all' | 'nik' | 'webhook';
  sort: 'newest' | 'donation_desc' | 'points_desc' | 'synced_desc';
}

export interface DonationFilters {
  search: string;
  status: 'all' | 'confirmed' | 'refunded';
  source: 'all' | 'nik' | 'webhook';
}

export interface WebhookFilters {
  status: 'all' | 'failed' | 'duplicate' | 'processed' | 'received';
  search: string;
}
