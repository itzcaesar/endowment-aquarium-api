import { randomBytes } from 'node:crypto';

import type {
  AppearanceInput,
  BigAquarium,
  EndowmentWebhook,
  GameEventsPage,
  Inventory,
  InventoryPurchaseInput,
  InventoryUpdateInput,
  PersonalAquarium,
  PersonalFish,
  PublicAquarium,
  TierCode,
} from '@telu/contracts';
import {
  accessoryCodeSchema,
  colorCodeSchema,
  resolveAccessoryCost,
  tierCodeSchema,
} from '@telu/contracts';
import { and, asc, desc, eq, gt, isNull, max, or, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { calculateHunger, moodForHunger } from '../modules/fish/hunger-service.js';
import { resolveTier, type TierDefinition } from '../modules/tiers/tier-service.js';
import { AppError } from '../shared/errors.js';
import type { DatabaseConnection } from '../db/client.js';
import * as schema from '../db/schema.js';
import { publicDonorName } from '../modules/donors/privacy-service.js';
import type {
  AppStore,
  AppearanceResult,
  AuthenticatedToken,
  DonorSyncInput,
  FeedFishResult,
  IssuedAccessToken,
  StatsWindow,
  StoreStats,
  SyncedDonor,
  WebhookProcessingResult,
} from './types.js';
import { eventBucketsFromAggregates } from '../modules/dashboard/hourly-buckets.js';

type AppDatabase = PostgresJsDatabase<typeof schema>;
type AppTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

const SOURCE = 'endowment';
const FEED_COOLDOWN_MS = 4 * 60 * 60 * 1000;
const MAX_POINTS = 2_147_483_647;
const STATIC_CACHE_TTL_MS = 60_000;
const BIG_AQUARIUM_CACHE_TTL_MS = 15_000;
const STATS_CACHE_TTL_MS = 5_000;

interface FishRow {
  id: string;
  speciesCode: string;
  assetCode: string;
  tierCode: string;
  displayName: string | null;
  colorCode: string;
  accessoryCode: string;
  hunger: number;
  mood: string;
  lastFedAt: Date | null;
  isActive: boolean;
  createdAt: Date;
}

function safeCursor(value: bigint | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const numeric = typeof value === 'bigint' ? Number(value) : Number(value);
  if (!Number.isSafeInteger(numeric) || numeric < 0) {
    throw new AppError(500, 'CURSOR_OVERFLOW', 'Cursor tidak dapat diserialisasi dengan aman');
  }
  return numeric;
}

function safeInt(value: bigint | number | string): number {
  const numeric = typeof value === 'bigint' ? Number(value) : Number(value);
  if (!Number.isSafeInteger(numeric)) {
    throw new AppError(500, 'NUMBER_OVERFLOW', 'Angka tidak dapat diserialisasi dengan aman');
  }
  return numeric;
}

function toIso(date: Date | null): string | null {
  return date?.toISOString() ?? null;
}

function toPersonalFish(row: FishRow, now: Date): PersonalFish {
  const hunger = calculateHunger(row.hunger, row.lastFedAt ?? row.createdAt, now);
  return {
    id: row.id,
    speciesCode: row.speciesCode,
    assetCode: row.assetCode,
    tierCode: tierCodeSchema.parse(row.tierCode),
    displayName: row.displayName,
    appearance: {
      colorCode: colorCodeSchema.parse(row.colorCode),
      accessoryCode: accessoryCodeSchema.parse(row.accessoryCode),
    },
    state: {
      hunger,
      mood: moodForHunger(hunger),
      isActive: row.isActive,
      lastFedAt: toIso(row.lastFedAt),
    },
    createdAt: row.createdAt.toISOString(),
  };
}

function toPublicFish(row: {
  id: string;
  speciesCode: string;
  assetCode: string;
  tierCode: string;
  donorDisplayName: string;
  colorCode: string;
  accessoryCode: string;
}): BigAquarium['fish'][number] {
  return {
    id: row.id,
    speciesCode: row.speciesCode,
    assetCode: row.assetCode,
    tierCode: tierCodeSchema.parse(row.tierCode),
    donorDisplayName: row.donorDisplayName,
    appearance: {
      colorCode: colorCodeSchema.parse(row.colorCode),
      accessoryCode: accessoryCodeSchema.parse(row.accessoryCode),
    },
  };
}

function highestTier(
  fishRows: readonly { tierCode: string; rarityOrder: number }[],
): TierCode | null {
  const highest = [...fishRows].sort((left, right) => right.rarityOrder - left.rarityOrder)[0];
  return highest ? tierCodeSchema.parse(highest.tierCode) : null;
}

export class PostgresStore implements AppStore {
  private tiersCache: { at: number; rows: TierDefinition[] } | null = null;
  private speciesCache: {
    at: number;
    byTier: Map<TierCode, string>;
  } | null = null;
  private readonly statsCache = new Map<StatsWindow, { at: number; value: StoreStats }>();
  private readonly statsInflight = new Map<StatsWindow, Promise<StoreStats>>();
  private readonly bigAquariumCache = new Map<number, { at: number; value: BigAquarium }>();

  public constructor(private readonly connection: DatabaseConnection) {}

  public async close(): Promise<void> {
    await this.connection.close();
  }

  public invalidateStatsCache(): void {
    this.statsCache.clear();
  }

  private get db(): AppDatabase {
    return this.connection.db;
  }

  private invalidateCaches(): void {
    this.statsCache.clear();
    this.bigAquariumCache.clear();
  }

  private async getCachedTiers(db: AppDatabase | AppTransaction): Promise<TierDefinition[]> {
    const now = Date.now();
    if (this.tiersCache && now - this.tiersCache.at < STATIC_CACHE_TTL_MS) {
      return this.tiersCache.rows;
    }
    const rows = await db
      .select({
        code: schema.fishTiers.code,
        minAmount: schema.fishTiers.minAmount,
        maxAmount: schema.fishTiers.maxAmount,
        rarityOrder: schema.fishTiers.rarityOrder,
      })
      .from(schema.fishTiers)
      .orderBy(asc(schema.fishTiers.rarityOrder));
    const parsed = rows.map((row) => ({ ...row, code: tierCodeSchema.parse(row.code) }));
    this.tiersCache = { at: now, rows: parsed };
    return parsed;
  }

  private async getSpeciesForTier(
    db: AppDatabase | AppTransaction,
    tierCode: TierCode,
  ): Promise<string> {
    const now = Date.now();
    if (this.speciesCache && now - this.speciesCache.at < STATIC_CACHE_TTL_MS) {
      const hit = this.speciesCache.byTier.get(tierCode);
      if (hit) return hit;
    }
    const rows = await db
      .select({
        code: schema.fishSpecies.code,
        defaultTierCode: schema.fishSpecies.defaultTierCode,
      })
      .from(schema.fishSpecies)
      .where(eq(schema.fishSpecies.active, true))
      .orderBy(asc(schema.fishSpecies.code));
    const byTier = new Map<TierCode, string>();
    for (const row of rows) {
      const tier = tierCodeSchema.parse(row.defaultTierCode);
      if (!byTier.has(tier)) byTier.set(tier, row.code);
    }
    this.speciesCache = { at: now, byTier };
    const selected = byTier.get(tierCode);
    if (!selected) {
      throw new AppError(500, 'SPECIES_NOT_CONFIGURED', 'Species untuk tier belum tersedia');
    }
    return selected;
  }

  private async aquariumBySlug(publicSlug: string) {
    const rows = await this.db
      .select({
        id: schema.aquariums.id,
        donorId: schema.aquariums.donorId,
        publicSlug: schema.aquariums.publicSlug,
        name: schema.aquariums.name,
        displayName: schema.donors.displayName,
        showNamePublicly: schema.donors.showNamePublicly,
      })
      .from(schema.aquariums)
      .innerJoin(schema.donors, eq(schema.donors.id, schema.aquariums.donorId))
      .where(eq(schema.aquariums.publicSlug, publicSlug))
      .limit(1);
    return rows[0] ?? null;
  }

  private async fishRowsForAquarium(
    database: AppDatabase | AppTransaction,
    aquariumId: string,
    includeInactive: boolean,
  ): Promise<(FishRow & { rarityOrder: number })[]> {
    const rows = await database
      .select({
        id: schema.fish.id,
        speciesCode: schema.fishSpecies.code,
        assetCode: schema.fishSpecies.unityAssetCode,
        tierCode: schema.fish.tierCode,
        displayName: schema.fish.displayName,
        colorCode: schema.fish.colorCode,
        accessoryCode: schema.fish.accessoryCode,
        hunger: schema.fish.hunger,
        mood: schema.fish.mood,
        lastFedAt: schema.fish.lastFedAt,
        isActive: schema.fish.isActive,
        createdAt: schema.fish.createdAt,
        rarityOrder: schema.fishTiers.rarityOrder,
      })
      .from(schema.fish)
      .innerJoin(schema.fishSpecies, eq(schema.fishSpecies.code, schema.fish.speciesCode))
      .innerJoin(schema.fishTiers, eq(schema.fishTiers.code, schema.fish.tierCode))
      .where(
        includeInactive
          ? eq(schema.fish.aquariumId, aquariumId)
          : and(eq(schema.fish.aquariumId, aquariumId), eq(schema.fish.isActive, true)),
      )
      .orderBy(desc(schema.fish.createdAt));
    return rows;
  }

  private async aquariumCursor(
    database: AppDatabase | AppTransaction,
    aquariumId: string,
  ): Promise<number> {
    const rows = await database
      .select({ cursor: max(schema.gameEvents.id) })
      .from(schema.gameEvents)
      .where(eq(schema.gameEvents.aquariumId, aquariumId));
    return safeCursor(rows[0]?.cursor);
  }

  private async globalCursor(database: AppDatabase | AppTransaction): Promise<number> {
    const rows = await database
      .select({ cursor: max(schema.gameEvents.id) })
      .from(schema.gameEvents);
    return safeCursor(rows[0]?.cursor);
  }

  public async getPersonalAquarium(donorId: string, now: Date): Promise<PersonalAquarium> {
    const rows = await this.db
      .select({
        aquariumId: schema.aquariums.id,
        publicSlug: schema.aquariums.publicSlug,
        name: schema.aquariums.name,
        displayName: schema.donors.displayName,
      })
      .from(schema.aquariums)
      .innerJoin(schema.donors, eq(schema.donors.id, schema.aquariums.donorId))
      .where(eq(schema.aquariums.donorId, donorId))
      .limit(1);
    const aquarium = rows[0];
    if (!aquarium) throw new AppError(404, 'AQUARIUM_NOT_FOUND', 'Aquarium tidak ditemukan');

    const [fishRows, syncCursor] = await Promise.all([
      this.fishRowsForAquarium(this.db, aquarium.aquariumId, true),
      this.aquariumCursor(this.db, aquarium.aquariumId),
    ]);
    const activeRows = fishRows.filter((row) => row.isActive);
    return {
      aquariumId: aquarium.aquariumId,
      publicSlug: aquarium.publicSlug,
      name: aquarium.name,
      owner: { displayName: aquarium.displayName },
      statistics: {
        fishCount: activeRows.length,
        highestTier: highestTier(activeRows),
      },
      fish: fishRows.map((row) => toPersonalFish(row, now)),
      syncCursor,
    };
  }

  public async getPublicAquarium(publicSlug: string, now: Date): Promise<PublicAquarium> {
    const aquarium = await this.aquariumBySlug(publicSlug);
    if (!aquarium) throw new AppError(404, 'AQUARIUM_NOT_FOUND', 'Aquarium tidak ditemukan');

    const [fishRows, syncCursor] = await Promise.all([
      this.fishRowsForAquarium(this.db, aquarium.id, false),
      this.aquariumCursor(this.db, aquarium.id),
    ]);
    return {
      aquariumId: aquarium.id,
      publicSlug: aquarium.publicSlug,
      name: aquarium.name,
      owner: {
        displayName: publicDonorName(aquarium.displayName, aquarium.showNamePublicly),
      },
      statistics: {
        fishCount: fishRows.length,
        highestTier: highestTier(fishRows),
      },
      fish: fishRows.map((row) => toPersonalFish(row, now)),
      syncCursor,
    };
  }

  public async getBigAquarium(limit: number): Promise<BigAquarium> {
    const cached = this.bigAquariumCache.get(limit);
    const nowMs = Date.now();
    if (cached && nowMs - cached.at < BIG_AQUARIUM_CACHE_TTL_MS) {
      return cached.value;
    }

    const sqlClient = this.connection.sql;
    const [rows, syncCursor] = await Promise.all([
      sqlClient<
        {
          id: string;
          species_code: string;
          asset_code: string;
          tier_code: string;
          donor_display_name: string | null;
          show_name_publicly: boolean;
          color_code: string;
          accessory_code: string;
        }[]
      >`
        select id, species_code, asset_code, tier_code, donor_display_name,
               show_name_publicly, color_code, accessory_code
        from (
          select f.id, s.code as species_code, s.unity_asset_code as asset_code,
                 f.tier_code, d.display_name as donor_display_name,
                 d.show_name_publicly, f.color_code, f.accessory_code, f.created_at,
                 row_number() over (partition by d.id order by f.created_at desc) as rn
          from fish f
          join aquariums a on a.id = f.aquarium_id
          join donors d on d.id = a.donor_id
          join fish_species s on s.code = f.species_code
          where f.is_active
        ) ranked
        where rn = 1
        order by created_at desc
        limit ${limit}`,
      this.globalCursor(this.db),
    ]);

    const result: BigAquarium = {
      mode: 'EXHIBITION',
      refreshAfterSeconds: 60,
      syncCursor,
      fish: rows.map((row) =>
        toPublicFish({
          id: row.id,
          speciesCode: row.species_code,
          assetCode: row.asset_code,
          tierCode: row.tier_code,
          donorDisplayName: publicDonorName(row.donor_display_name, row.show_name_publicly),
          colorCode: row.color_code,
          accessoryCode: row.accessory_code,
        }),
      ),
    };

    if (this.bigAquariumCache.size >= 50) {
      const oldestKey = this.bigAquariumCache.keys().next().value;
      if (oldestKey !== undefined) this.bigAquariumCache.delete(oldestKey);
    }
    this.bigAquariumCache.set(limit, { at: nowMs, value: result });
    return result;
  }

  public async authenticateToken(tokenHash: string, now: Date): Promise<AuthenticatedToken | null> {
    const rows = await this.db
      .select({
        donorId: schema.accessTokens.donorId,
        expiresAt: schema.accessTokens.expiresAt,
        usedAt: schema.accessTokens.usedAt,
      })
      .from(schema.accessTokens)
      .where(
        and(
          eq(schema.accessTokens.tokenHash, tokenHash),
          isNull(schema.accessTokens.revokedAt),
          or(isNull(schema.accessTokens.expiresAt), gt(schema.accessTokens.expiresAt, now)),
        ),
      )
      .limit(1);
    const token = rows[0];
    if (!token) return null;
    if (token.usedAt === null) {
      await this.db
        .update(schema.accessTokens)
        .set({ usedAt: now })
        .where(
          and(eq(schema.accessTokens.tokenHash, tokenHash), isNull(schema.accessTokens.usedAt)),
        );
    }
    return { donorId: token.donorId, expiresAt: token.expiresAt };
  }

  public async issueAccessToken(
    donorExternalId: string,
    tokenHash: string,
    expiresAt: Date | null,
  ): Promise<IssuedAccessToken> {
    const donorRows = await this.db
      .select({ id: schema.donors.id })
      .from(schema.donors)
      .where(eq(schema.donors.externalId, donorExternalId))
      .limit(1);
    const donor = donorRows[0];
    if (!donor) throw new AppError(404, 'DONOR_NOT_FOUND', 'Donor tidak ditemukan');
    return this.issueAccessTokenForDonor(donor.id, tokenHash, expiresAt);
  }

  public async issueAccessTokenForDonor(
    donorId: string,
    tokenHash: string,
    expiresAt: Date | null,
  ): Promise<IssuedAccessToken> {
    const rows = await this.db
      .insert(schema.accessTokens)
      .values({ donorId, tokenHash, expiresAt })
      .returning({
        donorId: schema.accessTokens.donorId,
        expiresAt: schema.accessTokens.expiresAt,
      });
    const issued = rows[0];
    if (!issued) throw new AppError(500, 'TOKEN_ISSUE_FAILED', 'Token tidak dapat dibuat');
    return issued;
  }

  public async syncDonor(input: DonorSyncInput, now: Date): Promise<SyncedDonor> {
    const totalDonation = BigInt(input.totalDonation);
    const synced = await this.db.transaction(async (tx) => {
      const tierRows = await this.getCachedTiers(tx);
      const tier = resolveTier(totalDonation, tierRows);

      const findDonor = async () =>
        (
          await tx
            .select({ id: schema.donors.id, tierCode: schema.donors.tierCode })
            .from(schema.donors)
            .where(or(eq(schema.donors.nik, input.nik), eq(schema.donors.externalId, input.nik)))
            .limit(1)
        )[0];

      // Insert-if-missing is idempotent: a concurrent first login for the same NIK waits on the
      // unique index, does nothing, and then reads the row the other request created.
      let existing = await findDonor();
      const isNewDonor = !existing;
      if (!existing) {
        await tx
          .insert(schema.donors)
          .values({
            nik: input.nik,
            externalId: input.nik,
            displayName: input.name,
            showNamePublicly: false,
            totalDonation,
            tierCode: tier?.code ?? null,
            lastSyncedAt: now,
          })
          .onConflictDoNothing();
        existing = await findDonor();
      }
      if (!existing) throw new AppError(500, 'DONOR_UPSERT_FAILED', 'Donor tidak dapat disimpan');
      const donorId = existing.id;

      // Serialise syncs for the same donor so points and fish are not double-applied.
      const locked = await tx
        .select({ tierCode: schema.donors.tierCode })
        .from(schema.donors)
        .where(eq(schema.donors.id, donorId))
        .for('update');
      const previousTier = isNewDonor ? null : (locked[0]?.tierCode ?? existing.tierCode);
      await tx
        .update(schema.donors)
        .set({
          nik: input.nik,
          displayName: input.name,
          totalDonation,
          tierCode: tier?.code ?? null,
          lastSyncedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.donors.id, donorId));

      const publicSlug = `aqr-${randomBytes(9).toString('base64url')}`;
      await tx
        .insert(schema.aquariums)
        .values({ donorId, publicSlug })
        .onConflictDoNothing({ target: schema.aquariums.donorId });
      const aquariumRows = await tx
        .select({ id: schema.aquariums.id, publicSlug: schema.aquariums.publicSlug })
        .from(schema.aquariums)
        .where(eq(schema.aquariums.donorId, donorId))
        .limit(1);
      const aquarium = aquariumRows[0];
      if (!aquarium)
        throw new AppError(500, 'AQUARIUM_CREATE_FAILED', 'Aquarium tidak dapat dibuat');

      // Points: only the increase in donation-derived points since the last grant is added, so
      // admin adjustments (and spending) are never undone by a later login.
      await tx
        .insert(schema.playerInventory)
        .values({ donorId })
        .onConflictDoNothing({ target: schema.playerInventory.donorId });
      const inventoryRows = await tx
        .select({
          points: schema.playerInventory.points,
          granted: schema.playerInventory.donationPointsGranted,
        })
        .from(schema.playerInventory)
        .where(eq(schema.playerInventory.donorId, donorId))
        .limit(1);
      const inventory = inventoryRows[0] ?? { points: 0, granted: 0 };
      const earned = Math.min(MAX_POINTS, Math.floor(input.totalDonation / 10_000));
      if (earned > inventory.granted) {
        await tx
          .update(schema.playerInventory)
          .set({
            points: Math.min(MAX_POINTS, inventory.points + (earned - inventory.granted)),
            donationPointsGranted: earned,
            updatedAt: now,
          })
          .where(eq(schema.playerInventory.donorId, donorId));
      }

      // Fish: sync manages only the fish it created. Donation and admin fish are never touched,
      // and an admin's deactivation or tier override stands until the donor's real tier changes.
      const syncRows = await tx
        .select({
          id: schema.fish.id,
          tierCode: schema.fish.tierCode,
          isActive: schema.fish.isActive,
          deactivatedReason: schema.fish.deactivatedReason,
        })
        .from(schema.fish)
        .where(
          and(eq(schema.fish.aquariumId, aquarium.id), eq(schema.fish.source, 'endowment_sync')),
        )
        .orderBy(desc(schema.fish.createdAt))
        .limit(1);
      const syncFish = syncRows[0];
      const tierChanged = (tier?.code ?? null) !== previousTier;
      const event = (fishId: string, eventType: string, payload: Record<string, unknown>) =>
        tx
          .insert(schema.gameEvents)
          .values({ aquariumId: aquarium.id, fishId, eventType, payload });

      if (tier) {
        const speciesCode = await this.getSpeciesForTier(tx, tier.code);
        const payload = {
          tierCode: tier.code,
          speciesCode,
          source: 'endowment.sync',
        };

        if (!syncFish) {
          const created = await tx
            .insert(schema.fish)
            .values({
              aquariumId: aquarium.id,
              donationId: null,
              tierCode: tier.code,
              speciesCode,
              source: 'endowment_sync',
            })
            .returning({ id: schema.fish.id });
          const createdFish = created[0];
          if (!createdFish)
            throw new AppError(500, 'FISH_CREATE_FAILED', 'Fish tidak dapat dibuat');
          await event(createdFish.id, 'fish.created', payload);
        } else if (!syncFish.isActive && syncFish.deactivatedReason === 'endowment_below_common') {
          // Only undo deactivations that sync itself made; admin/refund deactivations stand.
          await tx
            .update(schema.fish)
            .set({
              isActive: true,
              deactivatedReason: null,
              tierCode: tier.code,
              speciesCode,
              updatedAt: now,
            })
            .where(eq(schema.fish.id, syncFish.id));
          await event(syncFish.id, 'fish.created', { ...payload, reactivated: true });
        } else if (syncFish.isActive && tierChanged && syncFish.tierCode !== tier.code) {
          await tx
            .update(schema.fish)
            .set({ tierCode: tier.code, speciesCode, updatedAt: now })
            .where(eq(schema.fish.id, syncFish.id));
          await event(syncFish.id, 'fish.tier_changed', payload);
        }
      } else if (syncFish?.isActive) {
        await tx
          .update(schema.fish)
          .set({ isActive: false, deactivatedReason: 'endowment_below_common', updatedAt: now })
          .where(eq(schema.fish.id, syncFish.id));
        await event(syncFish.id, 'fish.deactivated', { reason: 'endowment.total_below_common' });
      }

      return {
        donorId,
        nik: input.nik,
        name: input.name,
        tierCode: tier ? tierCodeSchema.parse(tier.code) : null,
        totalDonation: input.totalDonation,
        publicSlug: aquarium.publicSlug,
      };
    });

    this.invalidateCaches();
    return synced;
  }

  public async getStats(now: Date, window: StatsWindow = '24h'): Promise<StoreStats> {
    const nowMs = Date.now();
    const cached = this.statsCache.get(window);
    if (cached && nowMs - cached.at < STATS_CACHE_TTL_MS) {
      return cached.value;
    }
    const inflight = this.statsInflight.get(window);
    if (inflight) {
      return inflight;
    }

    const run = this.computeStats(now, window)
      .then((value) => {
        this.statsCache.set(window, { at: Date.now(), value });
        return value;
      })
      .finally(() => {
        this.statsInflight.delete(window);
      });
    this.statsInflight.set(window, run);
    return run;
  }

  private async computeStats(now: Date, window: StatsWindow): Promise<StoreStats> {
    const sqlClient = this.connection.sql;
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const lookbackHours = window === '24h' ? 25 : window === '7d' ? 8 * 24 : 31 * 24;
    const windowStart = new Date(now.getTime() - lookbackHours * 60 * 60 * 1000).toISOString();
    const bucketsQuery =
      window === '24h'
        ? sqlClient<{ bucket: Date | string; count: number }[]>`
            select date_trunc('hour', created_at) as bucket, count(*)::int as count
            from game_events
            where created_at >= ${windowStart}::timestamptz
            group by 1`
        : sqlClient<{ bucket: Date | string; count: number }[]>`
            select (date_trunc('day', created_at at time zone 'UTC') at time zone 'UTC') as bucket,
                   count(*)::int as count
            from game_events
            where created_at >= ${windowStart}::timestamptz
            group by 1`;
    const nowIso = now.toISOString();
    const [
      donorRows,
      tierRows,
      donationRows,
      webhookRows,
      pointRows,
      hungryRows,
      topDonorRows,
      topPointsRows,
      hourlyRows,
      recentRows,
    ] = await Promise.all([
      sqlClient<{ total: number; nik_synced: number; synced_24h: number; total_idr: string }[]>`
          select count(*)::int as total,
                 count(nik)::int as nik_synced,
                 count(*) filter (where last_synced_at >= ${dayAgo}::timestamptz)::int as synced_24h,
                 coalesce(sum(total_donation), 0)::text as total_idr
          from donors`,
      sqlClient<{ code: string; count: number }[]>`
          select t.code, count(f.id)::int as count
          from fish_tiers t
          left join fish f on f.tier_code = t.code and f.is_active
          group by t.code, t.rarity_order
          order by t.rarity_order`,
      sqlClient<{ status: string; count: number }[]>`
          select status::text as status, count(*)::int as count from donations group by status`,
      sqlClient<{ status: string; count: number; last_24h: number }[]>`
          select status::text as status, count(*)::int as count,
                 count(*) filter (where received_at >= ${dayAgo}::timestamptz)::int as last_24h
          from webhook_events group by status`,
      sqlClient<{ points: string }[]>`
          select coalesce(sum(points), 0)::text as points from player_inventory`,
      sqlClient<{ count: number }[]>`
          select count(*)::int as count
          from fish
          where is_active
            and greatest(
              0,
              hunger - floor(
                greatest(0, extract(epoch from (${nowIso}::timestamptz - coalesce(last_fed_at, created_at))) / 3600)
              )::int * 5
            ) < 30`,
      sqlClient<
        {
          id: string;
          display_name: string | null;
          tier: string | null;
          total_donation: string;
          points: number | null;
          active_fish: number;
        }[]
      >`
          select d.id, d.display_name, d.tier, d.total_donation::text,
                 i.points,
                 (select count(*)::int from fish f where f.aquarium_id = a.id and f.is_active) as active_fish
          from donors d
          left join aquariums a on a.donor_id = d.id
          left join player_inventory i on i.donor_id = d.id
          where d.total_donation > 0
          order by d.total_donation desc, d.created_at asc
          limit 8`,
      sqlClient<
        {
          id: string;
          display_name: string | null;
          tier: string | null;
          total_donation: string;
          points: number;
        }[]
      >`
          select d.id, d.display_name, d.tier, d.total_donation::text, i.points
          from donors d
          join player_inventory i on i.donor_id = d.id
          where i.points > 0
          order by i.points desc, d.total_donation desc
          limit 8`,
      bucketsQuery,
      sqlClient<
        {
          id: string;
          event_type: string;
          tier_code: string | null;
          public_slug: string;
          created_at: Date | string;
        }[]
      >`
          select e.id::text as id, e.event_type, f.tier_code, a.public_slug, e.created_at
          from game_events e
          join aquariums a on a.id = e.aquarium_id
          left join fish f on f.id = e.fish_id
          order by e.id desc
          limit 12`,
    ]);

    const donors = donorRows[0];
    const countFor = (rows: { status: string; count: number }[], status: string) =>
      rows.find((row) => row.status === status)?.count ?? 0;
    return {
      donors: {
        total: donors?.total ?? 0,
        nikSynced: donors?.nik_synced ?? 0,
        syncedLast24h: donors?.synced_24h ?? 0,
      },
      fishByTier: tierRows.map((row) => ({
        tierCode: tierCodeSchema.parse(row.code),
        count: row.count,
      })),
      donations: {
        confirmed: countFor(donationRows, 'confirmed'),
        refunded: countFor(donationRows, 'refunded'),
      },
      webhooks: {
        received: countFor(webhookRows, 'received'),
        processed: countFor(webhookRows, 'processed'),
        duplicate: countFor(webhookRows, 'duplicate'),
        failed: countFor(webhookRows, 'failed'),
        last24h: webhookRows.reduce((sum, row) => sum + row.last_24h, 0),
      },
      inventoryPoints: safeInt(pointRows[0]?.points ?? '0'),
      totalDonationIdr: safeInt(donors?.total_idr ?? '0'),
      hungryFishCount: hungryRows[0]?.count ?? 0,
      topDonors: topDonorRows.map((row) => ({
        id: row.id,
        name: row.display_name,
        tierCode: row.tier ? tierCodeSchema.parse(row.tier) : null,
        totalDonation: safeInt(row.total_donation),
        points: row.points ?? 0,
        activeFish: row.active_fish,
      })),
      topPointEarners: topPointsRows.map((row) => ({
        id: row.id,
        name: row.display_name,
        tierCode: row.tier ? tierCodeSchema.parse(row.tier) : null,
        totalDonation: safeInt(row.total_donation),
        points: row.points,
      })),
      activityWindow: window,
      hourlyEvents: eventBucketsFromAggregates(now, window, hourlyRows),
      recentEvents: recentRows.map((row) => ({
        id: safeCursor(row.id),
        eventType: row.event_type,
        tierCode: row.tier_code,
        publicSlug: row.public_slug,
        createdAt: new Date(row.created_at).toISOString(),
      })),
    };
  }

  public async getInventory(donorId: string): Promise<Inventory> {
    await this.db
      .insert(schema.playerInventory)
      .values({ donorId })
      .onConflictDoNothing({ target: schema.playerInventory.donorId });
    const rows = await this.db
      .select({
        points: schema.playerInventory.points,
        ownedAccessories: schema.playerInventory.ownedAccessories,
      })
      .from(schema.playerInventory)
      .where(eq(schema.playerInventory.donorId, donorId))
      .limit(1);
    const inventory = rows[0];
    if (!inventory)
      throw new AppError(500, 'INVENTORY_UNAVAILABLE', 'Inventory tidak dapat dibaca');
    return inventory;
  }

  public async updateInventory(
    donorId: string,
    input: InventoryUpdateInput,
    now: Date,
  ): Promise<Inventory> {
    if (!Number.isInteger(input.pointsDelta) || input.pointsDelta >= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'pointsDelta harus bernilai negatif');
    }
    const result = await this.db.transaction(async (tx) => {
      await tx
        .insert(schema.playerInventory)
        .values({ donorId })
        .onConflictDoNothing({ target: schema.playerInventory.donorId });
      const rows = await tx
        .select({
          points: schema.playerInventory.points,
          ownedAccessories: schema.playerInventory.ownedAccessories,
        })
        .from(schema.playerInventory)
        .where(eq(schema.playerInventory.donorId, donorId))
        .for('update')
        .limit(1);
      const current = rows[0];
      if (!current)
        throw new AppError(500, 'INVENTORY_UNAVAILABLE', 'Inventory tidak dapat dibaca');

      const nextPoints = current.points + input.pointsDelta;
      if (nextPoints < 0) {
        throw new AppError(409, 'INSUFFICIENT_POINTS', 'Poin tidak mencukupi', {
          currentPoints: current.points,
          requestedDelta: input.pointsDelta,
        });
      }

      await tx
        .update(schema.playerInventory)
        .set({
          points: nextPoints,
          updatedAt: now,
        })
        .where(eq(schema.playerInventory.donorId, donorId));

      return { points: nextPoints, ownedAccessories: current.ownedAccessories };
    });
    this.invalidateCaches();
    return result;
  }

  public async purchaseAccessory(
    donorId: string,
    input: InventoryPurchaseInput,
    now: Date,
  ): Promise<Inventory> {
    const cost = resolveAccessoryCost(input.accessoryCode, input.cost);
    const result = await this.db.transaction(async (tx) => {
      await tx
        .insert(schema.playerInventory)
        .values({ donorId })
        .onConflictDoNothing({ target: schema.playerInventory.donorId });
      const rows = await tx
        .select({
          points: schema.playerInventory.points,
          ownedAccessories: schema.playerInventory.ownedAccessories,
        })
        .from(schema.playerInventory)
        .where(eq(schema.playerInventory.donorId, donorId))
        .for('update')
        .limit(1);
      const current = rows[0];
      if (!current)
        throw new AppError(500, 'INVENTORY_UNAVAILABLE', 'Inventory tidak dapat dibaca');

      if (current.ownedAccessories.includes(input.accessoryCode)) {
        throw new AppError(409, 'ACCESSORY_ALREADY_OWNED', 'Aksesoris sudah dimiliki', {
          accessoryCode: input.accessoryCode,
        });
      }
      if (current.points < cost) {
        throw new AppError(409, 'INSUFFICIENT_POINTS', 'Poin tidak mencukupi', {
          currentPoints: current.points,
          requiredPoints: cost,
        });
      }

      const nextPoints = current.points - cost;
      const nextOwned = [...current.ownedAccessories, input.accessoryCode];

      await tx
        .update(schema.playerInventory)
        .set({
          points: nextPoints,
          ownedAccessories: nextOwned,
          updatedAt: now,
        })
        .where(eq(schema.playerInventory.donorId, donorId));

      return { points: nextPoints, ownedAccessories: nextOwned };
    });
    this.invalidateCaches();
    return result;
  }

  public async feedFish(donorId: string, fishId: string, now: Date): Promise<FeedFishResult> {
    const result = await this.db.transaction(async (tx) => {
      const rows = await tx
        .select({
          id: schema.fish.id,
          aquariumId: schema.fish.aquariumId,
          speciesCode: schema.fishSpecies.code,
          assetCode: schema.fishSpecies.unityAssetCode,
          tierCode: schema.fish.tierCode,
          displayName: schema.fish.displayName,
          colorCode: schema.fish.colorCode,
          accessoryCode: schema.fish.accessoryCode,
          hunger: schema.fish.hunger,
          mood: schema.fish.mood,
          lastFedAt: schema.fish.lastFedAt,
          isActive: schema.fish.isActive,
          createdAt: schema.fish.createdAt,
          donorId: schema.aquariums.donorId,
        })
        .from(schema.fish)
        .innerJoin(schema.aquariums, eq(schema.aquariums.id, schema.fish.aquariumId))
        .innerJoin(schema.fishSpecies, eq(schema.fishSpecies.code, schema.fish.speciesCode))
        .where(and(eq(schema.fish.id, fishId), eq(schema.aquariums.donorId, donorId)))
        .for('update', { of: schema.fish })
        .limit(1);
      const fishRow = rows[0];
      if (!fishRow) throw new AppError(404, 'FISH_NOT_FOUND', 'Fish tidak ditemukan');
      if (!fishRow.isActive) throw new AppError(409, 'FISH_INACTIVE', 'Fish sudah tidak aktif');
      if (fishRow.lastFedAt && now.getTime() - fishRow.lastFedAt.getTime() < FEED_COOLDOWN_MS) {
        const nextFeedAt = new Date(fishRow.lastFedAt.getTime() + FEED_COOLDOWN_MS);
        throw new AppError(409, 'FEEDING_COOLDOWN_ACTIVE', 'Feeding masih dalam cooldown', {
          nextFeedAt: nextFeedAt.toISOString(),
        });
      }

      await tx
        .update(schema.fish)
        .set({ hunger: 100, mood: 'happy', lastFedAt: now, updatedAt: now })
        .where(eq(schema.fish.id, fishId));
      await tx.insert(schema.gameEvents).values({
        aquariumId: fishRow.aquariumId,
        fishId,
        eventType: 'fish.fed',
        payload: { hunger: 100, mood: 'happy', lastFedAt: now.toISOString() },
      });

      const personalFish = toPersonalFish(
        {
          ...fishRow,
          mood: 'happy',
          hunger: 100,
          lastFedAt: now,
        },
        now,
      );
      return {
        fish: personalFish,
        nextFeedAt: new Date(now.getTime() + FEED_COOLDOWN_MS).toISOString(),
      };
    });
    this.invalidateCaches();
    return result;
  }

  public async updateAppearance(
    donorId: string,
    fishId: string,
    appearance: AppearanceInput,
    now: Date,
  ): Promise<AppearanceResult> {
    const result = await this.db.transaction(async (tx) => {
      const rows = await tx
        .select({
          id: schema.fish.id,
          aquariumId: schema.fish.aquariumId,
          speciesCode: schema.fishSpecies.code,
          assetCode: schema.fishSpecies.unityAssetCode,
          tierCode: schema.fish.tierCode,
          displayName: schema.fish.displayName,
          colorCode: schema.fish.colorCode,
          accessoryCode: schema.fish.accessoryCode,
          hunger: schema.fish.hunger,
          mood: schema.fish.mood,
          lastFedAt: schema.fish.lastFedAt,
          isActive: schema.fish.isActive,
          createdAt: schema.fish.createdAt,
        })
        .from(schema.fish)
        .innerJoin(schema.aquariums, eq(schema.aquariums.id, schema.fish.aquariumId))
        .innerJoin(schema.fishSpecies, eq(schema.fishSpecies.code, schema.fish.speciesCode))
        .where(and(eq(schema.fish.id, fishId), eq(schema.aquariums.donorId, donorId)))
        .for('update', { of: schema.fish })
        .limit(1);
      const fishRow = rows[0];
      if (!fishRow) throw new AppError(404, 'FISH_NOT_FOUND', 'Fish tidak ditemukan');
      if (!fishRow.isActive) throw new AppError(409, 'FISH_INACTIVE', 'Fish sudah tidak aktif');

      if (appearance.accessoryCode !== 'NONE') {
        const invRows = await tx
          .select({ ownedAccessories: schema.playerInventory.ownedAccessories })
          .from(schema.playerInventory)
          .where(eq(schema.playerInventory.donorId, donorId))
          .limit(1);
        const owned = invRows[0]?.ownedAccessories ?? [];
        if (!owned.includes(appearance.accessoryCode)) {
          throw new AppError(403, 'ACCESSORY_NOT_OWNED', 'Aksesoris belum dimiliki', {
            accessoryCode: appearance.accessoryCode,
          });
        }
      }

      await tx
        .update(schema.fish)
        .set({
          colorCode: appearance.colorCode,
          accessoryCode: appearance.accessoryCode,
          updatedAt: now,
        })
        .where(eq(schema.fish.id, fishId));
      await tx.insert(schema.gameEvents).values({
        aquariumId: fishRow.aquariumId,
        fishId,
        eventType: 'fish.customized',
        payload: { colorCode: appearance.colorCode, accessoryCode: appearance.accessoryCode },
      });
      return {
        fish: toPersonalFish(
          { ...fishRow, colorCode: appearance.colorCode, accessoryCode: appearance.accessoryCode },
          now,
        ),
      };
    });
    this.invalidateCaches();
    return result;
  }

  public async getEvents(
    publicSlug: string,
    after: number,
    limit: number,
  ): Promise<GameEventsPage> {
    const aquarium = await this.aquariumBySlug(publicSlug);
    if (!aquarium) throw new AppError(404, 'AQUARIUM_NOT_FOUND', 'Aquarium tidak ditemukan');

    const rows = await this.db
      .select({
        id: schema.gameEvents.id,
        fishId: schema.gameEvents.fishId,
        eventType: schema.gameEvents.eventType,
        payload: schema.gameEvents.payload,
        createdAt: schema.gameEvents.createdAt,
      })
      .from(schema.gameEvents)
      .where(
        and(eq(schema.gameEvents.aquariumId, aquarium.id), gt(schema.gameEvents.id, BigInt(after))),
      )
      .orderBy(asc(schema.gameEvents.id))
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    return {
      events: pageRows.map((row) => ({
        cursor: safeCursor(row.id),
        eventType: row.eventType,
        fishId: row.fishId,
        payload: row.payload,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor: pageRows.length ? safeCursor(pageRows[pageRows.length - 1]?.id) : after,
      hasMore,
    };
  }

  public async processWebhook(
    event: EndowmentWebhook,
    rawPayload: Record<string, unknown>,
  ): Promise<WebhookProcessingResult> {
    const now = new Date();
    try {
      const outcome = await this.db.transaction(async (tx) => {
        const inserted = await tx
          .insert(schema.webhookEvents)
          .values({
            source: SOURCE,
            externalEventId: event.eventId,
            eventType: event.eventType,
            payload: rawPayload,
            signatureValid: true,
            status: 'received',
            processingAttempts: 1,
          })
          .onConflictDoNothing({
            target: [schema.webhookEvents.source, schema.webhookEvents.externalEventId],
          })
          .returning({ id: schema.webhookEvents.id });
        const webhook = inserted[0];
        if (!webhook) return { duplicate: true };

        const tierRows = await this.getCachedTiers(tx);

        if (event.eventType === 'donation.confirmed') {
          const existingDonation = await tx
            .select({ id: schema.donations.id })
            .from(schema.donations)
            .where(
              and(
                eq(schema.donations.source, SOURCE),
                eq(schema.donations.externalDonationId, event.data.donationId),
              ),
            )
            .limit(1);
          if (existingDonation[0]) {
            await tx
              .update(schema.webhookEvents)
              .set({ status: 'duplicate', processedAt: now })
              .where(eq(schema.webhookEvents.id, webhook.id));
            return { duplicate: true };
          }

          const tier = resolveTier(BigInt(event.data.amount), tierRows);
          if (!tier) {
            throw new AppError(422, 'NO_MATCHING_TIER', 'Nominal donasi tidak memiliki tier ikan');
          }

          const donorRows = await tx
            .insert(schema.donors)
            .values({
              externalId: event.data.donor.externalId,
              displayName: event.data.donor.name,
              email: event.data.donor.email,
              showNamePublicly: event.data.donor.showName,
            })
            .onConflictDoUpdate({
              target: schema.donors.externalId,
              set: {
                displayName: sql`coalesce(${schema.donors.displayName}, excluded.display_name)`,
                email: sql`coalesce(${schema.donors.email}, excluded.email)`,
                updatedAt: now,
              },
            })
            .returning({ id: schema.donors.id });
          const donorRef = donorRows[0];
          if (!donorRef)
            throw new AppError(500, 'DONOR_UPSERT_FAILED', 'Donor tidak dapat disimpan');

          const lockedDonors = await tx
            .select({ id: schema.donors.id, totalDonation: schema.donors.totalDonation })
            .from(schema.donors)
            .where(eq(schema.donors.id, donorRef.id))
            .for('update')
            .limit(1);
          const lockedDonor = lockedDonors[0];
          if (!lockedDonor)
            throw new AppError(500, 'DONOR_UPSERT_FAILED', 'Donor tidak dapat dikunci');

          const newTotal = lockedDonor.totalDonation + BigInt(event.data.amount);
          const donorTier = resolveTier(newTotal, tierRows);
          await tx
            .update(schema.donors)
            .set({
              totalDonation: newTotal,
              tierCode: donorTier?.code ?? null,
              updatedAt: now,
            })
            .where(eq(schema.donors.id, lockedDonor.id));

          await tx
            .insert(schema.playerInventory)
            .values({ donorId: lockedDonor.id })
            .onConflictDoNothing({ target: schema.playerInventory.donorId });
          const invRows = await tx
            .select({
              points: schema.playerInventory.points,
              granted: schema.playerInventory.donationPointsGranted,
            })
            .from(schema.playerInventory)
            .where(eq(schema.playerInventory.donorId, lockedDonor.id))
            .for('update')
            .limit(1);
          const inv = invRows[0] ?? { points: 0, granted: 0 };
          const earned = Math.min(MAX_POINTS, Math.floor(safeInt(newTotal) / 10_000));
          if (earned > inv.granted) {
            await tx
              .update(schema.playerInventory)
              .set({
                points: Math.min(MAX_POINTS, inv.points + (earned - inv.granted)),
                donationPointsGranted: earned,
                updatedAt: now,
              })
              .where(eq(schema.playerInventory.donorId, lockedDonor.id));
          }

          const aquariumSlug = `aqr-${randomBytes(9).toString('base64url')}`;
          await tx
            .insert(schema.aquariums)
            .values({ donorId: lockedDonor.id, publicSlug: aquariumSlug })
            .onConflictDoNothing({ target: schema.aquariums.donorId });
          const aquariumRows = await tx
            .select({ id: schema.aquariums.id })
            .from(schema.aquariums)
            .where(eq(schema.aquariums.donorId, lockedDonor.id))
            .limit(1);
          const aquarium = aquariumRows[0];
          if (!aquarium)
            throw new AppError(500, 'AQUARIUM_CREATE_FAILED', 'Aquarium tidak dapat dibuat');

          const donationRows = await tx
            .insert(schema.donations)
            .values({
              donorId: lockedDonor.id,
              webhookEventId: webhook.id,
              source: SOURCE,
              externalDonationId: event.data.donationId,
              amount: BigInt(event.data.amount),
              currency: event.data.currency,
              status: 'confirmed',
              donatedAt: new Date(event.data.donatedAt),
            })
            .returning({ id: schema.donations.id });
          const donation = donationRows[0];
          if (!donation)
            throw new AppError(500, 'DONATION_CREATE_FAILED', 'Donasi tidak dapat disimpan');

          const speciesCode = await this.getSpeciesForTier(tx, tier.code);

          const fishRows = await tx
            .insert(schema.fish)
            .values({
              aquariumId: aquarium.id,
              donationId: donation.id,
              tierCode: tier.code,
              speciesCode,
            })
            .returning({ id: schema.fish.id });
          const createdFish = fishRows[0];
          if (!createdFish)
            throw new AppError(500, 'FISH_CREATE_FAILED', 'Fish tidak dapat dibuat');

          await tx.insert(schema.gameEvents).values({
            aquariumId: aquarium.id,
            fishId: createdFish.id,
            eventType: 'fish.created',
            payload: { tierCode: tier.code, speciesCode },
          });
          await tx
            .update(schema.webhookEvents)
            .set({ status: 'processed', processedAt: now })
            .where(eq(schema.webhookEvents.id, webhook.id));
          return { duplicate: false };
        }

        const donationRows = await tx
          .select({
            id: schema.donations.id,
            donorId: schema.donations.donorId,
            amount: schema.donations.amount,
            status: schema.donations.status,
          })
          .from(schema.donations)
          .where(
            and(
              eq(schema.donations.source, SOURCE),
              eq(schema.donations.externalDonationId, event.data.donationId),
            ),
          )
          .for('update')
          .limit(1);
        const donation = donationRows[0];
        if (!donation) throw new AppError(404, 'DONATION_NOT_FOUND', 'Donasi tidak ditemukan');
        if (donation.status === 'refunded') {
          await tx
            .update(schema.webhookEvents)
            .set({ status: 'duplicate', processedAt: now })
            .where(eq(schema.webhookEvents.id, webhook.id));
          return { duplicate: true };
        }

        await tx
          .update(schema.donations)
          .set({ status: 'refunded', updatedAt: now })
          .where(eq(schema.donations.id, donation.id));

        const lockedDonors = await tx
          .select({ id: schema.donors.id, totalDonation: schema.donors.totalDonation })
          .from(schema.donors)
          .where(eq(schema.donors.id, donation.donorId))
          .for('update')
          .limit(1);
        const lockedDonor = lockedDonors[0];
        if (lockedDonor) {
          const newTotal =
            lockedDonor.totalDonation > donation.amount
              ? lockedDonor.totalDonation - donation.amount
              : 0n;
          const donorTier = resolveTier(newTotal, tierRows);
          await tx
            .update(schema.donors)
            .set({
              totalDonation: newTotal,
              tierCode: donorTier?.code ?? null,
              updatedAt: now,
            })
            .where(eq(schema.donors.id, lockedDonor.id));
        }

        const fishRows = await tx
          .select({
            id: schema.fish.id,
            aquariumId: schema.fish.aquariumId,
            isActive: schema.fish.isActive,
          })
          .from(schema.fish)
          .where(eq(schema.fish.donationId, donation.id))
          .for('update')
          .limit(1);
        const refundedFish = fishRows[0];
        if (!refundedFish)
          throw new AppError(404, 'FISH_NOT_FOUND', 'Fish terkait donasi tidak ditemukan');
        if (refundedFish.isActive) {
          await tx
            .update(schema.fish)
            .set({ isActive: false, deactivatedReason: 'refund', updatedAt: now })
            .where(eq(schema.fish.id, refundedFish.id));
          await tx.insert(schema.gameEvents).values({
            aquariumId: refundedFish.aquariumId,
            fishId: refundedFish.id,
            eventType: 'fish.deactivated',
            payload: { reason: 'donation.refunded' },
          });
        }
        await tx
          .update(schema.webhookEvents)
          .set({ status: 'processed', processedAt: now })
          .where(eq(schema.webhookEvents.id, webhook.id));
        return { duplicate: false };
      });

      if (!outcome.duplicate) this.invalidateCaches();
      return outcome;
    } catch (error) {
      await this.recordWebhookFailure(event, rawPayload, error);
      if (error instanceof AppError) throw error;
      throw new AppError(500, 'WEBHOOK_PROCESSING_FAILED', 'Webhook gagal diproses');
    }
  }

  private async recordWebhookFailure(
    event: EndowmentWebhook,
    rawPayload: Record<string, unknown>,
    error: unknown,
  ): Promise<void> {
    const errorMessage =
      error instanceof AppError ? `${error.code}: ${error.message}` : 'Internal processing error';
    try {
      await this.db
        .insert(schema.webhookEvents)
        .values({
          source: SOURCE,
          externalEventId: event.eventId,
          eventType: event.eventType,
          payload: rawPayload,
          signatureValid: true,
          status: 'failed',
          processingAttempts: 1,
          errorMessage,
        })
        .onConflictDoUpdate({
          target: [schema.webhookEvents.source, schema.webhookEvents.externalEventId],
          set: {
            status: 'failed',
            signatureValid: true,
            processingAttempts: sql`${schema.webhookEvents.processingAttempts} + 1`,
            errorMessage,
          },
        });
    } catch {
      /* never mask the original processing failure */
    }
  }
}
