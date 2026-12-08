import { randomBytes } from 'node:crypto';

import {
  MIN_CUSTOM_ACCESSORY_COST,
  accessoryCatalogPrices,
  accessoryCodes,
  colorCodes,
  endowmentWebhookSchema,
} from '@telu/contracts';
import type { Sql, TransactionSql } from 'postgres';

import { calculateHunger, moodForHunger } from '../fish/hunger-service.js';
import { AppError } from '../../shared/errors.js';
import type { AppStore } from '../../store/types.js';
import type {
  AuditQuery,
  DonationListQuery,
  DonorListQuery,
  DonorUpdateInput,
  FishBatchInput,
  FishCreateInput,
  FishListQuery,
  FishUpdateInput,
  InventoryUpdateInput,
  WebhookListQuery,
  WebhookReplayInput,
} from './admin-schemas.js';

type Db = Sql | TransactionSql;

const EXPORT_BATCH_SIZE = 500;

export interface AdminActor {
  ip: string | null;
  name?: string | null;
}

/** postgres-js may return timestamps as strings when prepared statements are disabled. */
function iso(value: Date | string | null): string | null {
  if (value === null) return null;
  return new Date(value).toISOString();
}

function safeNumber(value: string | number | bigint): number {
  const numeric = typeof value === 'bigint' ? Number(value) : Number(value);
  if (!Number.isSafeInteger(numeric)) {
    throw new AppError(500, 'NUMBER_OVERFLOW', 'Angka tidak dapat diserialisasi dengan aman');
  }
  return numeric;
}

interface FishRow {
  id: string;
  aquarium_id: string;
  public_slug: string;
  donor_id: string;
  donor_name: string | null;
  donor_nik: string | null;
  donor_email: string | null;
  donor_external_id: string | null;
  tier_code: string;
  species_code: string;
  species_name: string;
  unity_asset_code: string;
  display_name: string | null;
  color_code: string;
  accessory_code: string;
  hunger: number;
  last_fed_at: Date | string | null;
  is_active: boolean;
  deactivated_reason: string | null;
  donation_id: string | null;
  source: string;
  created_at: Date | string;
  updated_at: Date | string;
}

function toAdminFish(row: FishRow, now: Date) {
  const createdAt = new Date(row.created_at);
  const lastFedAt = row.last_fed_at === null ? null : new Date(row.last_fed_at);
  const hunger = calculateHunger(row.hunger, lastFedAt ?? createdAt, now);
  return {
    id: row.id,
    aquariumId: row.aquarium_id,
    publicSlug: row.public_slug,
    donationId: row.donation_id,
    donor: {
      id: row.donor_id,
      name: row.donor_name,
      nik: row.donor_nik,
      email: row.donor_email,
      externalId: row.donor_external_id,
    },
    tierCode: row.tier_code,
    species: { code: row.species_code, name: row.species_name },
    assetCode: row.unity_asset_code,
    displayName: row.display_name,
    colorCode: row.color_code,
    accessoryCode: row.accessory_code,
    hunger,
    mood: moodForHunger(hunger),
    lastFedAt: iso(row.last_fed_at),
    isActive: row.is_active,
    deactivatedReason: row.deactivated_reason,
    source:
      row.source === 'admin'
        ? 'Admin'
        : row.source === 'endowment_sync'
          ? 'NIK sync'
          : row.donation_id
            ? 'Donation webhook'
            : 'NIK sync or admin',
    sourceCode: row.source,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export type AdminFish = ReturnType<typeof toAdminFish>;

function pageOf<T>(items: T[], total: number, page: number, pageSize: number) {
  return { items, page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export class AdminService {
  public constructor(private readonly sql: Sql) {}

  // ---------------------------------------------------------------- catalog
  public async catalog() {
    const [tiers, species] = await Promise.all([
      this.sql<{ code: string; name: string; min_amount: string; max_amount: string | null }[]>`
        select code, name, min_amount::text, max_amount::text
        from fish_tiers order by rarity_order`,
      this.sql<
        {
          code: string;
          name: string;
          default_tier_code: string;
          unity_asset_code: string;
          active: boolean;
        }[]
      >`
        select code, name, default_tier_code, unity_asset_code, active
        from fish_species order by code`,
    ]);
    return {
      tiers: tiers.map((tier) => ({
        code: tier.code,
        name: tier.name,
        minAmount: safeNumber(tier.min_amount),
        maxAmount: tier.max_amount === null ? null : safeNumber(tier.max_amount),
      })),
      species: species.map((item) => ({
        code: item.code,
        name: item.name,
        defaultTierCode: item.default_tier_code,
        assetCode: item.unity_asset_code,
        active: item.active,
      })),
      colorCodes: [...colorCodes],
      accessoryCodes: [...accessoryCodes],
      accessoryPrices: { ...accessoryCatalogPrices },
      minCustomAccessoryCost: MIN_CUSTOM_ACCESSORY_COST,
    };
  }

  // ------------------------------------------------------------------- fish
  private fishSelect(db: Db) {
    return db`
      select f.id, f.aquarium_id, a.public_slug, d.id as donor_id, d.display_name as donor_name,
             d.nik as donor_nik, d.email as donor_email, d.external_id as donor_external_id,
             f.tier_code, f.species_code, s.name as species_name,
             s.unity_asset_code, f.display_name, f.color_code, f.accessory_code, f.hunger,
             f.last_fed_at, f.is_active, f.deactivated_reason, f.donation_id, f.source,
             f.created_at, f.updated_at
      from fish f
      join aquariums a on a.id = f.aquarium_id
      join donors d on d.id = a.donor_id
      join fish_species s on s.code = f.species_code`;
  }

  public async listFish(query: FishListQuery, now: Date) {
    const sql = this.sql;
    const search = query.search ? `%${query.search.replace(/[%_\\]/g, '\\$&')}%` : null;
    const nowIso = now.toISOString();
    const effectiveHunger = sql`greatest(0, f.hunger - floor(greatest(0, extract(epoch from (${nowIso}::timestamptz - coalesce(f.last_fed_at, f.created_at))) / 3600))::int * 5)`;
    const where = sql`
      where true
      ${query.status === 'active' ? sql`and f.is_active` : query.status === 'inactive' ? sql`and not f.is_active` : sql``}
      ${query.tier ? sql`and f.tier_code = ${query.tier}` : sql``}
      ${query.species ? sql`and f.species_code = ${query.species}` : sql``}
      ${query.source && query.source !== 'all' ? sql`and f.source = ${query.source}` : sql``}
      ${
        query.mood === 'hungry'
          ? sql`and ${effectiveHunger} < 30`
          : query.mood === 'neutral'
            ? sql`and ${effectiveHunger} >= 30 and ${effectiveHunger} < 70`
            : query.mood === 'happy'
              ? sql`and ${effectiveHunger} >= 70`
              : sql``
      }
      ${query.donorId ? sql`and d.id = ${query.donorId}::uuid` : sql``}
      ${
        search
          ? sql`and (d.display_name ilike ${search} or f.display_name ilike ${search}
                 or a.public_slug ilike ${search} or d.nik ilike ${search}
                 or d.email ilike ${search} or d.external_id ilike ${search}
                 or f.id::text = ${query.search ?? ''})`
          : sql``
      }`;
    const offset = (query.page - 1) * query.pageSize;
    const [rows, counts] = await Promise.all([
      sql<FishRow[]>`${this.fishSelect(sql)} ${where}
        order by f.created_at desc limit ${query.pageSize} offset ${offset}`,
      sql<{ total: number }[]>`
        select count(*)::int as total from fish f
        join aquariums a on a.id = f.aquarium_id
        join donors d on d.id = a.donor_id ${where}`,
    ]);
    return pageOf(
      rows.map((row) => toAdminFish(row, now)),
      counts[0]?.total ?? 0,
      query.page,
      query.pageSize,
    );
  }

  public async *exportFish(now: Date): AsyncGenerator<AdminFish[]> {
    let cursor: { createdAt: string; id: string } | null = null;
    for (;;) {
      const rows: FishRow[] = await this.sql<FishRow[]>`
        ${this.fishSelect(this.sql)}
        ${
          cursor
            ? this
                .sql`where (f.created_at, f.id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
            : this.sql``
        }
        order by f.created_at desc, f.id desc
        limit ${EXPORT_BATCH_SIZE}`;
      if (rows.length === 0) return;
      yield rows.map((row) => toAdminFish(row, now));
      if (rows.length < EXPORT_BATCH_SIZE) return;
      const last = rows[rows.length - 1]!;
      cursor = { createdAt: iso(last.created_at)!, id: last.id };
    }
  }

  public async getFish(id: string, now: Date, db: Db = this.sql): Promise<AdminFish> {
    const rows = await db<FishRow[]>`${this.fishSelect(db)} where f.id = ${id}::uuid`;
    const row = rows[0];
    if (!row) throw new AppError(404, 'FISH_NOT_FOUND', 'Fish tidak ditemukan');
    return toAdminFish(row, now);
  }

  private async speciesFor(db: Db, speciesCode: string) {
    const rows = await db<{ code: string; default_tier_code: string; active: boolean }[]>`
      select code, default_tier_code, active from fish_species where code = ${speciesCode}`;
    const species = rows[0];
    if (!species) throw new AppError(400, 'UNKNOWN_SPECIES', 'Species tidak dikenal');
    return species;
  }

  public async createFish(input: FishCreateInput, actor: AdminActor, now: Date) {
    return this.sql.begin(async (tx) => {
      const donors = await tx<
        { id: string }[]
      >`select id from donors where id = ${input.donorId}::uuid`;
      if (!donors[0]) throw new AppError(404, 'DONOR_NOT_FOUND', 'Donor tidak ditemukan');
      const species = await this.speciesFor(tx, input.speciesCode);
      if (!species.active) throw new AppError(400, 'SPECIES_INACTIVE', 'Species tidak aktif');
      const tierCode = input.tierCode ?? species.default_tier_code;

      const slug = `aqr-${randomBytes(9).toString('base64url')}`;
      await tx`insert into aquariums (donor_id, public_slug) values (${input.donorId}::uuid, ${slug})
               on conflict (donor_id) do nothing`;
      const aquarium = (
        await tx<{ id: string }[]>`select id from aquariums where donor_id = ${input.donorId}::uuid`
      )[0];
      if (!aquarium)
        throw new AppError(500, 'AQUARIUM_CREATE_FAILED', 'Aquarium tidak dapat dibuat');

      const created = await tx<{ id: string }[]>`
        insert into fish (aquarium_id, tier_code, species_code, display_name, color_code,
                          accessory_code, source)
        values (${aquarium.id}::uuid, ${tierCode}, ${species.code}, ${input.displayName ?? null},
                ${input.colorCode}, ${input.accessoryCode}, 'admin')
        returning id`;
      const fishId = created[0]?.id;
      if (!fishId) throw new AppError(500, 'FISH_CREATE_FAILED', 'Fish tidak dapat dibuat');

      await this.gameEvent(tx, aquarium.id, fishId, 'fish.created', {
        tierCode,
        speciesCode: species.code,
        source: 'admin',
      });
      const fish = await this.getFish(fishId, now, tx);
      await this.audit(tx, actor, 'fish.create', 'fish', fishId, { after: fish }, input.reason);
      return fish;
    });
  }

  public async updateFish(id: string, input: FishUpdateInput, actor: AdminActor, now: Date) {
    return this.sql.begin(async (tx) => this.updateFishTx(tx, id, input, actor, now));
  }

  public async batchUpdateFish(input: FishBatchInput, actor: AdminActor, now: Date) {
    const uniqueIds = [...new Set(input.fishIds)].sort();
    const nowIso = now.toISOString();
    return this.sql.begin(async (tx) => {
      // Lock all rows in deterministic ID order in one round-trip to prevent deadlocks and N+1 churn.
      const locked = await tx<{ id: string }[]>`
        select id from fish where id = any(${uniqueIds}::uuid[]) order by id for update`;
      if (locked.length !== uniqueIds.length) {
        throw new AppError(404, 'FISH_NOT_FOUND', 'Fish tidak ditemukan');
      }

      const beforeRows = await tx<FishRow[]>`
        ${this.fishSelect(tx)} where f.id = any(${uniqueIds}::uuid[])`;
      const beforeById = new Map(beforeRows.map((row) => [row.id, toAdminFish(row, now)]));

      if (input.action === 'feed') {
        await tx`
          update fish
          set hunger = 100, last_fed_at = ${nowIso}::timestamptz, updated_at = ${nowIso}::timestamptz
          where id = any(${uniqueIds}::uuid[])`;
      } else {
        const isActive = input.action === 'activate';
        await tx`
          update fish
          set is_active = ${isActive},
              deactivated_reason = ${isActive ? null : 'admin'},
              updated_at = ${nowIso}::timestamptz
          where id = any(${uniqueIds}::uuid[])`;
      }

      const afterRows = await tx<FishRow[]>`
        ${this.fishSelect(tx)} where f.id = any(${uniqueIds}::uuid[])`;
      const afterById = new Map(afterRows.map((row) => [row.id, toAdminFish(row, now)]));

      const items: AdminFish[] = [];
      const eventAquariumIds: string[] = [];
      const eventFishIds: string[] = [];
      const eventTypes: string[] = [];
      const eventPayloads: string[] = [];
      const auditTargetIds: string[] = [];
      const auditChanges: string[] = [];

      for (const id of uniqueIds) {
        const before = beforeById.get(id)!;
        const after = afterById.get(id)!;
        items.push(after);

        const changes: Record<string, { from: unknown; to: unknown }> = {};
        if (before.isActive !== after.isActive) {
          changes.isActive = { from: before.isActive, to: after.isActive };
          eventAquariumIds.push(after.aquariumId);
          eventFishIds.push(id);
          eventTypes.push(after.isActive ? 'fish.created' : 'fish.deactivated');
          eventPayloads.push(
            JSON.stringify(
              after.isActive
                ? {
                    tierCode: after.tierCode,
                    speciesCode: after.species.code,
                    source: 'admin',
                    reactivated: true,
                  }
                : { reason: 'admin' },
            ),
          );
        }
        if (input.action === 'feed') {
          changes.hunger = { from: before.hunger, to: 100 };
          eventAquariumIds.push(after.aquariumId);
          eventFishIds.push(id);
          eventTypes.push('fish.fed');
          eventPayloads.push(JSON.stringify({ hunger: 100, source: 'admin' }));
        }

        auditTargetIds.push(id);
        auditChanges.push(JSON.stringify(changes));
      }

      if (eventFishIds.length > 0) {
        await tx`
          insert into game_events (aquarium_id, fish_id, event_type, payload)
          select * from unnest(
            ${eventAquariumIds}::uuid[],
            ${eventFishIds}::uuid[],
            ${eventTypes}::varchar[],
            ${eventPayloads}::jsonb[]
          )`;
      }

      const label = this.actorLabel(actor);
      const reasonValue = input.reason && input.reason.length > 0 ? input.reason : null;
      await tx`
        insert into admin_audit_log (action, target_type, target_id, changes, reason, actor_ip)
        select 'fish.update', 'fish', t.target_id, t.changes, ${reasonValue}, ${label}
        from unnest(${auditTargetIds}::varchar[], ${auditChanges}::jsonb[]) as t(target_id, changes)`;

      return { updatedCount: items.length, items };
    });
  }

  private async updateFishTx(
    tx: TransactionSql,
    id: string,
    input: Partial<FishUpdateInput>,
    actor: AdminActor,
    now: Date,
  ) {
    // Lock first, then read: the snapshot cannot go stale before the update.
    const lockedRows = await tx`select id from fish where id = ${id}::uuid for update`;
    if (lockedRows.length === 0) throw new AppError(404, 'FISH_NOT_FOUND', 'Fish tidak ditemukan');
    const before = await this.getFish(id, now, tx);

    if (input.speciesCode) await this.speciesFor(tx, input.speciesCode);
    const nowIso = now.toISOString();
    // Only the fields the admin sent are written, so concurrent player changes to other
    // fields (e.g. appearance) are never overwritten.
    const sets = [
      input.displayName !== undefined ? tx`display_name = ${input.displayName}` : null,
      input.tierCode !== undefined ? tx`tier_code = ${input.tierCode}` : null,
      input.speciesCode !== undefined ? tx`species_code = ${input.speciesCode}` : null,
      input.colorCode !== undefined ? tx`color_code = ${input.colorCode}` : null,
      input.accessoryCode !== undefined ? tx`accessory_code = ${input.accessoryCode}` : null,
      input.isActive !== undefined
        ? tx`is_active = ${input.isActive},
               deactivated_reason = ${input.isActive ? null : 'admin'}`
        : null,
      input.hunger !== undefined
        ? tx`hunger = ${input.hunger}, last_fed_at = ${nowIso}::timestamptz`
        : null,
    ].filter((fragment) => fragment !== null);
    const assignments = sets.reduce((joined, fragment) => tx`${joined}, ${fragment}`);
    await tx`update fish set ${assignments}, updated_at = ${nowIso}::timestamptz
             where id = ${id}::uuid`;
    const after = await this.getFish(id, now, tx);

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const compare: Array<[string, unknown, unknown]> = [
      ['displayName', before.displayName, after.displayName],
      ['tierCode', before.tierCode, after.tierCode],
      ['speciesCode', before.species.code, after.species.code],
      ['colorCode', before.colorCode, after.colorCode],
      ['accessoryCode', before.accessoryCode, after.accessoryCode],
      ['isActive', before.isActive, after.isActive],
    ];
    for (const [key, from, to] of compare) if (from !== to) changes[key] = { from, to };
    if (input.hunger !== undefined) changes.hunger = { from: before.hunger, to: input.hunger };

    // Emit the same event types the Unity client already understands.
    const aquariumId = after.aquariumId;
    if (changes.isActive) {
      await this.gameEvent(
        tx,
        aquariumId,
        id,
        // Reactivation reuses fish.created so existing Unity clients re-spawn the fish.
        after.isActive ? 'fish.created' : 'fish.deactivated',
        after.isActive
          ? {
              tierCode: after.tierCode,
              speciesCode: after.species.code,
              source: 'admin',
              reactivated: true,
            }
          : { reason: 'admin' },
      );
    }
    if (changes.tierCode || changes.speciesCode) {
      await this.gameEvent(tx, aquariumId, id, 'fish.tier_changed', {
        tierCode: after.tierCode,
        speciesCode: after.species.code,
        source: 'admin',
      });
    }
    if (changes.colorCode || changes.accessoryCode || changes.displayName) {
      await this.gameEvent(tx, aquariumId, id, 'fish.customized', {
        colorCode: after.colorCode,
        accessoryCode: after.accessoryCode,
        source: 'admin',
      });
    }
    if (changes.hunger) {
      await this.gameEvent(tx, aquariumId, id, 'fish.fed', {
        hunger: input.hunger,
        source: 'admin',
      });
    }

    await this.audit(tx, actor, 'fish.update', 'fish', id, changes, input.reason);
    return after;
  }

  /** Game events and admin audit entries for one fish, newest first. */
  public async fishHistory(id: string, limit = 50) {
    await this.getFish(id, new Date());
    const [events, audit] = await Promise.all([
      this.sql<
        {
          id: string;
          event_type: string;
          payload: Record<string, unknown> | string;
          created_at: Date | string;
        }[]
      >`select id::text as id, event_type, payload, created_at from game_events
        where fish_id = ${id}::uuid order by game_events.id desc limit ${limit}`,
      this.sql<
        {
          id: string;
          action: string;
          changes: Record<string, unknown> | string;
          reason: string | null;
          created_at: Date | string;
        }[]
      >`select id::text as id, action, changes, reason, created_at from admin_audit_log
        where target_type = 'fish' and target_id = ${id}
        order by admin_audit_log.id desc limit ${limit}`,
    ]);
    const parse = (value: Record<string, unknown> | string) =>
      typeof value === 'string' ? (JSON.parse(value) as Record<string, unknown>) : value;
    return [
      ...events.map((row) => ({
        kind: 'game-event' as const,
        type: row.event_type,
        details: parse(row.payload),
        reason: null,
        at: iso(row.created_at) ?? '',
      })),
      ...audit.map((row) => ({
        kind: 'admin' as const,
        type: row.action,
        details: parse(row.changes),
        reason: row.reason,
        at: iso(row.created_at) ?? '',
      })),
    ]
      .sort((left, right) => right.at.localeCompare(left.at))
      .slice(0, limit);
  }

  // ----------------------------------------------------------------- donors
  public async listDonors(query: DonorListQuery) {
    const sql = this.sql;
    const search = query.search ? `%${query.search.replace(/[%_\\]/g, '\\$&')}%` : null;
    const where = sql`
      where true
      ${query.tier ? sql`and d.tier = ${query.tier}` : sql``}
      ${query.source === 'nik' ? sql`and d.nik is not null` : query.source === 'webhook' ? sql`and d.nik is null` : sql``}
      ${
        search
          ? sql`and (d.display_name ilike ${search} or a.public_slug ilike ${search}
                 or d.nik ilike ${search} or d.email ilike ${search}
                 or d.external_id ilike ${search} or d.id::text = ${query.search ?? ''})`
          : sql``
      }`;
    const offset = (query.page - 1) * query.pageSize;
    const [rows, counts] = await Promise.all([
      sql<
        {
          id: string;
          external_id: string | null;
          display_name: string | null;
          nik: string | null;
          email: string | null;
          show_name_publicly: boolean;
          total_donation: string;
          tier: string | null;
          last_synced_at: Date | string | null;
          created_at: Date | string;
          updated_at: Date | string;
          aquarium_id: string | null;
          public_slug: string | null;
          aquarium_name: string | null;
          active_fish: number;
          points: number | null;
          donation_points_granted: number | null;
          owned_accessories: string[] | string | null;
        }[]
      >`
        select d.id, d.external_id, d.display_name, d.nik, d.email, d.show_name_publicly,
               d.total_donation::text, d.tier, d.last_synced_at, d.created_at, d.updated_at,
               a.id as aquarium_id, a.public_slug, a.name as aquarium_name,
               coalesce(fc.active_fish, 0) as active_fish,
               i.points, i.donation_points_granted, i.owned_accessories
        from donors d
        left join aquariums a on a.donor_id = d.id
        left join lateral (
          select count(*)::int as active_fish from fish f
          where f.aquarium_id = a.id and f.is_active
        ) fc on true
        left join player_inventory i on i.donor_id = d.id
        ${where}
        ${
          query.sort === 'donation_desc'
            ? sql`order by d.total_donation desc, d.created_at desc`
            : query.sort === 'points_desc'
              ? sql`order by coalesce(i.points, 0) desc, d.created_at desc`
              : query.sort === 'synced_desc'
                ? sql`order by d.last_synced_at desc nulls last, d.created_at desc`
                : sql`order by d.created_at desc`
        }
        limit ${query.pageSize} offset ${offset}`,
      sql<{ total: number }[]>`
        select count(*)::int as total from donors d left join aquariums a on a.donor_id = d.id ${where}`,
    ]);
    return pageOf(
      rows.map((row) => this.mapDonorRow(row)),
      counts[0]?.total ?? 0,
      query.page,
      query.pageSize,
    );
  }

  public async *exportDonors() {
    type DonorExportRow = {
      id: string;
      external_id: string | null;
      display_name: string | null;
      nik: string | null;
      email: string | null;
      show_name_publicly: boolean;
      total_donation: string;
      tier: string | null;
      last_synced_at: Date | string | null;
      created_at: Date | string;
      updated_at: Date | string;
      aquarium_id: string | null;
      public_slug: string | null;
      aquarium_name: string | null;
      active_fish: number;
      points: number | null;
      donation_points_granted: number | null;
      owned_accessories: string[] | string | null;
    };
    let cursor: { createdAt: string; id: string } | null = null;
    for (;;) {
      const rows: DonorExportRow[] = await this.sql<DonorExportRow[]>`
        select d.id, d.external_id, d.display_name, d.nik, d.email, d.show_name_publicly,
               d.total_donation::text, d.tier, d.last_synced_at, d.created_at, d.updated_at,
               a.id as aquarium_id, a.public_slug, a.name as aquarium_name,
               coalesce(fc.active_fish, 0) as active_fish,
               i.points, i.donation_points_granted, i.owned_accessories
        from donors d
        left join aquariums a on a.donor_id = d.id
        left join lateral (
          select count(*)::int as active_fish from fish f
          where f.aquarium_id = a.id and f.is_active
        ) fc on true
        left join player_inventory i on i.donor_id = d.id
        ${
          cursor
            ? this
                .sql`where (d.created_at, d.id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
            : this.sql``
        }
        order by d.created_at desc, d.id desc
        limit ${EXPORT_BATCH_SIZE}`;
      if (rows.length === 0) return;
      yield rows.map((row) => this.mapDonorRow(row));
      if (rows.length < EXPORT_BATCH_SIZE) return;
      const last = rows[rows.length - 1]!;
      cursor = { createdAt: iso(last.created_at)!, id: last.id };
    }
  }

  private mapDonorRow(row: {
    id: string;
    external_id: string | null;
    display_name: string | null;
    nik: string | null;
    email: string | null;
    show_name_publicly: boolean;
    total_donation: string;
    tier: string | null;
    last_synced_at: Date | string | null;
    created_at: Date | string;
    updated_at: Date | string;
    aquarium_id: string | null;
    public_slug: string | null;
    aquarium_name: string | null;
    active_fish: number;
    points: number | null;
    donation_points_granted: number | null;
    owned_accessories: string[] | string | null;
  }) {
    const owned =
      typeof row.owned_accessories === 'string'
        ? (JSON.parse(row.owned_accessories) as string[])
        : (row.owned_accessories ?? []);
    return {
      id: row.id,
      externalId: row.external_id,
      name: row.display_name,
      nik: row.nik,
      email: row.email,
      source: row.nik ? 'nik' : 'webhook',
      showNamePublicly: row.show_name_publicly,
      totalDonation: safeNumber(row.total_donation),
      tierCode: row.tier,
      aquariumId: row.aquarium_id,
      publicSlug: row.public_slug,
      aquariumName: row.aquarium_name,
      activeFish: row.active_fish,
      points: row.points ?? 0,
      donationPointsGranted: row.donation_points_granted ?? 0,
      ownedAccessories: owned,
      lastSyncedAt: iso(row.last_synced_at),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    };
  }

  public async getDonor(id: string, now: Date, db: Db = this.sql) {
    const rows = await db<
      {
        id: string;
        external_id: string | null;
        display_name: string | null;
        nik: string | null;
        email: string | null;
        show_name_publicly: boolean;
        total_donation: string;
        tier: string | null;
        last_synced_at: Date | string | null;
        created_at: Date | string;
        updated_at: Date | string;
        aquarium_id: string | null;
        public_slug: string | null;
        aquarium_name: string | null;
        points: number | null;
        donation_points_granted: number | null;
        owned_accessories: string[] | string | null;
      }[]
    >`
      select d.id, d.external_id, d.display_name, d.nik, d.email, d.show_name_publicly,
             d.total_donation::text, d.tier, d.last_synced_at, d.created_at, d.updated_at,
             a.id as aquarium_id, a.public_slug, a.name as aquarium_name,
             i.points, i.donation_points_granted, i.owned_accessories
      from donors d
      left join aquariums a on a.donor_id = d.id
      left join player_inventory i on i.donor_id = d.id
      where d.id = ${id}::uuid`;
    const donor = rows[0];
    if (!donor) throw new AppError(404, 'DONOR_NOT_FOUND', 'Donor tidak ditemukan');

    const [fishRows, donations] = await Promise.all([
      donor.aquarium_id
        ? db<FishRow[]>`${this.fishSelect(db)} where f.aquarium_id = ${donor.aquarium_id}::uuid
                        order by f.created_at desc`
        : Promise.resolve([] as FishRow[]),
      db<
        {
          id: string;
          external_donation_id: string;
          source: string;
          amount: string;
          currency: string;
          status: string;
          donated_at: Date | string;
        }[]
      >`
        select id, external_donation_id, source, amount::text, currency, status::text, donated_at
        from donations
        where donor_id = ${id}::uuid order by donated_at desc`,
    ]);
    const owned =
      typeof donor.owned_accessories === 'string'
        ? (JSON.parse(donor.owned_accessories) as string[])
        : (donor.owned_accessories ?? []);

    return {
      id: donor.id,
      externalId: donor.external_id,
      name: donor.display_name,
      nik: donor.nik,
      email: donor.email,
      source: donor.nik ? 'nik' : 'webhook',
      canResync: donor.nik !== null,
      showNamePublicly: donor.show_name_publicly,
      totalDonation: safeNumber(donor.total_donation),
      tierCode: donor.tier,
      lastSyncedAt: iso(donor.last_synced_at),
      createdAt: iso(donor.created_at),
      updatedAt: iso(donor.updated_at),
      aquarium: donor.aquarium_id
        ? { id: donor.aquarium_id, publicSlug: donor.public_slug, name: donor.aquarium_name }
        : null,
      inventory: {
        points: donor.points ?? 0,
        donationPointsGranted: donor.donation_points_granted ?? 0,
        ownedAccessories: owned,
      },
      fish: fishRows.map((row) => toAdminFish(row, now)),
      donations: donations.map((row) => ({
        id: row.id,
        externalDonationId: row.external_donation_id,
        source: row.source,
        amount: safeNumber(row.amount),
        currency: row.currency,
        status: row.status,
        donatedAt: iso(row.donated_at),
      })),
    };
  }

  /** Returns the raw NIK only for the server-side re-sync, never to the browser. */
  public async donorNik(id: string): Promise<string> {
    const rows = await this.sql<
      { nik: string | null }[]
    >`select nik from donors where id = ${id}::uuid`;
    if (!rows[0]) throw new AppError(404, 'DONOR_NOT_FOUND', 'Donor tidak ditemukan');
    if (!rows[0].nik) {
      throw new AppError(
        409,
        'DONOR_HAS_NO_NIK',
        'Donor ini berasal dari webhook dan tidak memiliki NIK',
      );
    }
    return rows[0].nik;
  }

  public async updateDonor(id: string, input: DonorUpdateInput, actor: AdminActor, now: Date) {
    return this.sql.begin(async (tx) => {
      const locked = await tx<{ id: string }[]>`
        select id from donors where id = ${id}::uuid for update`;
      if (!locked[0]) throw new AppError(404, 'DONOR_NOT_FOUND', 'Donor tidak ditemukan');

      const before = await this.getDonor(id, now, tx);
      await tx`
        update donors set
          display_name = ${input.displayName ?? before.name},
          show_name_publicly = ${input.showNamePublicly ?? before.showNamePublicly},
          updated_at = ${now.toISOString()}::timestamptz
        where id = ${id}::uuid`;
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      if (input.displayName !== undefined && input.displayName !== before.name)
        changes.displayName = { from: before.name, to: input.displayName };
      if (
        input.showNamePublicly !== undefined &&
        input.showNamePublicly !== before.showNamePublicly
      )
        changes.showNamePublicly = { from: before.showNamePublicly, to: input.showNamePublicly };
      await this.audit(tx, actor, 'donor.update', 'donor', id, changes, input.reason);
      return this.getDonor(id, now, tx);
    });
  }

  public async updateInventory(
    id: string,
    input: InventoryUpdateInput,
    actor: AdminActor,
    now: Date,
  ) {
    return this.sql.begin(async (tx) => {
      const donors = await tx<{ id: string }[]>`select id from donors where id = ${id}::uuid`;
      if (!donors[0]) throw new AppError(404, 'DONOR_NOT_FOUND', 'Donor tidak ditemukan');
      await tx`insert into player_inventory (donor_id) values (${id}::uuid) on conflict (donor_id) do nothing`;
      const rows = await tx<{ points: number; owned_accessories: string[] | string }[]>`
        select points, owned_accessories from player_inventory where donor_id = ${id}::uuid for update`;
      const current = rows[0];
      if (!current)
        throw new AppError(500, 'INVENTORY_UNAVAILABLE', 'Inventory tidak dapat dibaca');
      const owned: string[] =
        typeof current.owned_accessories === 'string'
          ? (JSON.parse(current.owned_accessories) as string[])
          : current.owned_accessories;

      const points = current.points + (input.pointsDelta ?? 0);
      if (points < 0) {
        throw new AppError(
          409,
          'POINTS_WOULD_BE_NEGATIVE',
          `Poin tidak cukup (saat ini ${current.points})`,
        );
      }
      if (points > 2_147_483_647) throw new AppError(400, 'POINTS_TOO_LARGE', 'Poin terlalu besar');
      const revoke = new Set(input.revokeAccessories ?? []);
      const nextOwned = [...new Set([...owned, ...(input.grantAccessories ?? [])])].filter(
        (code) => !revoke.has(code as never),
      );

      await tx`
        update player_inventory set points = ${points},
          owned_accessories = ${JSON.stringify(nextOwned)}::jsonb,
          updated_at = ${now.toISOString()}::timestamptz
        where donor_id = ${id}::uuid`;
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      if (points !== current.points) changes.points = { from: current.points, to: points };
      if (JSON.stringify(nextOwned) !== JSON.stringify(owned)) {
        changes.ownedAccessories = { from: owned, to: nextOwned };
      }
      await this.audit(tx, actor, 'inventory.update', 'inventory', id, changes, input.reason);
      return { points, ownedAccessories: nextOwned };
    });
  }

  // --------------------------------------------------------------- webhooks
  public async listWebhooks(query: WebhookListQuery) {
    const sql = this.sql;
    const search = query.search ? `%${query.search.replace(/[%_\\]/g, '\\$&')}%` : null;
    const where = sql`
      where true
      ${query.status !== 'all' ? sql`and status = ${query.status}` : sql``}
      ${
        search
          ? sql`and (external_event_id ilike ${search} or event_type ilike ${search}
                 or coalesce(error_message, '') ilike ${search})`
          : sql``
      }`;
    const offset = (query.page - 1) * query.pageSize;
    const [rows, counts] = await Promise.all([
      sql<
        {
          id: string;
          source: string;
          external_event_id: string;
          event_type: string;
          payload: Record<string, unknown> | string;
          signature_valid: boolean;
          status: string;
          processing_attempts: number;
          error_message: string | null;
          received_at: Date | string;
          processed_at: Date | string | null;
        }[]
      >`
        select id, source, external_event_id, event_type, payload, signature_valid,
               status::text as status, processing_attempts, error_message, received_at, processed_at
        from webhook_events ${where}
        order by received_at desc limit ${query.pageSize} offset ${offset}`,
      sql<{ total: number }[]>`select count(*)::int as total from webhook_events ${where}`,
    ]);
    return pageOf(
      rows.map((row) => this.mapWebhookRow(row)),
      counts[0]?.total ?? 0,
      query.page,
      query.pageSize,
    );
  }

  public async *exportWebhooks() {
    type WebhookExportRow = {
      id: string;
      source: string;
      external_event_id: string;
      event_type: string;
      payload: Record<string, unknown> | string;
      signature_valid: boolean;
      status: string;
      processing_attempts: number;
      error_message: string | null;
      received_at: Date | string;
      processed_at: Date | string | null;
    };
    let cursor: { receivedAt: string; id: string } | null = null;
    for (;;) {
      const rows: WebhookExportRow[] = await this.sql<WebhookExportRow[]>`
        select id, source, external_event_id, event_type, payload, signature_valid,
               status::text as status, processing_attempts, error_message, received_at, processed_at
        from webhook_events
        ${
          cursor
            ? this
                .sql`where (received_at, id) < (${cursor.receivedAt}::timestamptz, ${cursor.id}::uuid)`
            : this.sql``
        }
        order by received_at desc, id desc
        limit ${EXPORT_BATCH_SIZE}`;
      if (rows.length === 0) return;
      yield rows.map((row) => this.mapWebhookRow(row));
      if (rows.length < EXPORT_BATCH_SIZE) return;
      const last = rows[rows.length - 1]!;
      cursor = { receivedAt: iso(last.received_at)!, id: last.id };
    }
  }

  private mapWebhookRow(row: {
    id: string;
    source: string;
    external_event_id: string;
    event_type: string;
    payload: Record<string, unknown> | string;
    signature_valid: boolean;
    status: string;
    processing_attempts: number;
    error_message: string | null;
    received_at: Date | string;
    processed_at: Date | string | null;
  }) {
    const parsed =
      typeof row.payload === 'string'
        ? (JSON.parse(row.payload) as Record<string, unknown>)
        : row.payload;
    return {
      id: row.id,
      source: row.source,
      externalEventId: row.external_event_id,
      eventType: row.event_type,
      signatureValid: row.signature_valid,
      status: row.status,
      processingAttempts: row.processing_attempts,
      errorMessage: row.error_message,
      donationId: typeof parsed.donationId === 'string' ? parsed.donationId : null,
      amount: typeof parsed.amount === 'number' ? parsed.amount : null,
      currency: typeof parsed.currency === 'string' ? parsed.currency : null,
      payload: parsed,
      receivedAt: iso(row.received_at),
      processedAt: iso(row.processed_at),
    };
  }

  public async replayWebhook(
    id: string,
    input: WebhookReplayInput,
    store: AppStore,
    actor: AdminActor,
    now: Date,
  ) {
    type WebhookRow = {
      id: string;
      source: string;
      external_event_id: string;
      event_type: string;
      payload: Record<string, unknown> | string;
      signature_valid: boolean;
      status: string;
      processing_attempts: number;
      error_message: string | null;
      received_at: Date | string;
      processed_at: Date | string | null;
    };
    const rows = await this.sql<WebhookRow[]>`
      select id, source, external_event_id, event_type, payload, signature_valid,
             status::text as status, processing_attempts, error_message, received_at, processed_at
      from webhook_events
      where id = ${id}::uuid
      limit 1`;
    const row = rows[0];
    if (!row) {
      throw new AppError(404, 'WEBHOOK_NOT_FOUND', 'Webhook tidak ditemukan');
    }
    if (row.status === 'processed' || row.status === 'duplicate') {
      throw new AppError(
        409,
        'WEBHOOK_ALREADY_HANDLED',
        'Webhook sudah berhasil diproses sebelumnya',
      );
    }
    const rawPayload =
      typeof row.payload === 'string'
        ? (JSON.parse(row.payload) as Record<string, unknown>)
        : row.payload;
    const parsed = endowmentWebhookSchema.safeParse(rawPayload);
    const nextAttempts = row.processing_attempts + 1;
    if (!parsed.success) {
      const reasonMsg = `Payload invalid untuk replay: ${parsed.error.issues[0]?.message ?? 'unknown schema error'}`;
      await this.sql`
        update webhook_events
        set processing_attempts = ${nextAttempts},
            error_message = ${reasonMsg},
            processed_at = ${now.toISOString()}::timestamptz
        where id = ${id}::uuid`;
      await this.audit(
        this.sql,
        actor,
        'webhook.replay_failed',
        'webhook',
        id,
        { error: reasonMsg, attempts: nextAttempts },
        input.reason,
      );
      throw new AppError(422, 'INVALID_WEBHOOK_PAYLOAD', reasonMsg);
    }

    await this.sql`delete from webhook_events where id = ${id}::uuid`;
    try {
      const result = await store.processWebhook(parsed.data, rawPayload);
      const updatedRows = await this.sql<WebhookRow[]>`
        update webhook_events
        set processing_attempts = ${nextAttempts}
        where source = ${row.source} and external_event_id = ${row.external_event_id}
        returning id, source, external_event_id, event_type, payload, signature_valid,
                  status::text as status, processing_attempts, error_message, received_at, processed_at`;
      const finalRow = updatedRows[0];
      await this.audit(
        this.sql,
        actor,
        'webhook.replay',
        'webhook',
        finalRow?.id ?? id,
        {
          externalEventId: row.external_event_id,
          duplicate: result.duplicate,
          attempts: nextAttempts,
        },
        input.reason,
      );
      return {
        replayed: true,
        duplicate: result.duplicate,
        webhook: finalRow ? this.mapWebhookRow(finalRow) : null,
      };
    } catch (error) {
      const errMessage = error instanceof Error ? error.message : 'Replay gagal';
      await this.sql`
        insert into webhook_events (
          id, source, external_event_id, event_type, payload, signature_valid,
          status, processing_attempts, error_message, received_at, processed_at
        ) values (
          ${row.id}::uuid, ${row.source}, ${row.external_event_id}, ${row.event_type},
          ${JSON.stringify(rawPayload)}::jsonb, ${row.signature_valid}, 'failed',
          ${nextAttempts}, ${errMessage}, ${new Date(row.received_at).toISOString()}::timestamptz,
          ${now.toISOString()}::timestamptz
        )
        on conflict (source, external_event_id) do update set
          status = 'failed',
          processing_attempts = ${nextAttempts},
          error_message = ${errMessage},
          processed_at = ${now.toISOString()}::timestamptz`;
      await this.audit(
        this.sql,
        actor,
        'webhook.replay_failed',
        'webhook',
        id,
        { error: errMessage, attempts: nextAttempts },
        input.reason,
      );
      throw error;
    }
  }

  public async listDonations(query: DonationListQuery) {
    const sql = this.sql;
    const search = query.search ? `%${query.search.replace(/[%_\\]/g, '\\$&')}%` : null;
    const where = sql`
      where true
      ${query.status !== 'all' ? sql`and dn.status::text = ${query.status}` : sql``}
      ${query.source === 'nik' ? sql`and d.nik is not null` : query.source === 'webhook' ? sql`and d.nik is null` : sql``}
      ${
        search
          ? sql`and (dn.external_donation_id ilike ${search} or coalesce(d.display_name, '') ilike ${search}
                 or coalesce(d.nik, '') ilike ${search} or coalesce(d.email, '') ilike ${search}
                 or coalesce(d.external_id, '') ilike ${search} or dn.id::text = ${query.search ?? ''})`
          : sql``
      }`;
    const offset = (query.page - 1) * query.pageSize;
    const [rows, counts] = await Promise.all([
      sql<
        {
          id: string;
          donor_id: string;
          donor_external_id: string | null;
          donor_nik: string | null;
          donor_name: string | null;
          donor_email: string | null;
          donor_tier: string | null;
          webhook_event_id: string | null;
          source: string;
          external_donation_id: string;
          amount: string;
          currency: string;
          status: string;
          donated_at: Date | string;
          created_at: Date | string;
          updated_at: Date | string;
        }[]
      >`
        select dn.id, dn.donor_id, d.external_id as donor_external_id, d.nik as donor_nik,
               d.display_name as donor_name, d.email as donor_email, d.tier as donor_tier,
               dn.webhook_event_id, dn.source, dn.external_donation_id, dn.amount::text,
               dn.currency, dn.status::text as status, dn.donated_at, dn.created_at, dn.updated_at
        from donations dn
        join donors d on d.id = dn.donor_id
        ${where}
        order by dn.donated_at desc
        limit ${query.pageSize} offset ${offset}`,
      sql<{ total: number }[]>`
        select count(*)::int as total from donations dn join donors d on d.id = dn.donor_id ${where}`,
    ]);
    return pageOf(
      rows.map((row) => this.mapDonationRow(row)),
      counts[0]?.total ?? 0,
      query.page,
      query.pageSize,
    );
  }

  public async *exportDonations() {
    type DonationExportRow = {
      id: string;
      donor_id: string;
      donor_external_id: string | null;
      donor_nik: string | null;
      donor_name: string | null;
      donor_email: string | null;
      donor_tier: string | null;
      webhook_event_id: string | null;
      source: string;
      external_donation_id: string;
      amount: string;
      currency: string;
      status: string;
      donated_at: Date | string;
      created_at: Date | string;
      updated_at: Date | string;
    };
    let cursor: { donatedAt: string; id: string } | null = null;
    for (;;) {
      const rows: DonationExportRow[] = await this.sql<DonationExportRow[]>`
        select dn.id, dn.donor_id, d.external_id as donor_external_id, d.nik as donor_nik,
               d.display_name as donor_name, d.email as donor_email, d.tier as donor_tier,
               dn.webhook_event_id, dn.source, dn.external_donation_id, dn.amount::text,
               dn.currency, dn.status::text as status, dn.donated_at, dn.created_at, dn.updated_at
        from donations dn
        join donors d on d.id = dn.donor_id
        ${
          cursor
            ? this
                .sql`where (dn.donated_at, dn.id) < (${cursor.donatedAt}::timestamptz, ${cursor.id}::uuid)`
            : this.sql``
        }
        order by dn.donated_at desc, dn.id desc
        limit ${EXPORT_BATCH_SIZE}`;
      if (rows.length === 0) return;
      yield rows.map((row) => this.mapDonationRow(row));
      if (rows.length < EXPORT_BATCH_SIZE) return;
      const last = rows[rows.length - 1]!;
      cursor = { donatedAt: iso(last.donated_at)!, id: last.id };
    }
  }

  private mapDonationRow(row: {
    id: string;
    donor_id: string;
    donor_external_id: string | null;
    donor_nik: string | null;
    donor_name: string | null;
    donor_email: string | null;
    donor_tier: string | null;
    webhook_event_id: string | null;
    source: string;
    external_donation_id: string;
    amount: string;
    currency: string;
    status: string;
    donated_at: Date | string;
    created_at: Date | string;
    updated_at: Date | string;
  }) {
    return {
      id: row.id,
      donorId: row.donor_id,
      donorExternalId: row.donor_external_id,
      donorNik: row.donor_nik,
      donorName: row.donor_name,
      donorEmail: row.donor_email,
      donorTierCode: row.donor_tier,
      webhookEventId: row.webhook_event_id,
      source: row.source,
      externalDonationId: row.external_donation_id,
      amount: safeNumber(row.amount),
      currency: row.currency,
      status: row.status,
      donatedAt: iso(row.donated_at),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    };
  }

  // ------------------------------------------------------------------ audit
  public async recordAudit(
    actor: AdminActor,
    action: string,
    targetType: string,
    targetId: string,
    changes: Record<string, unknown>,
    reason?: string,
  ) {
    await this.audit(this.sql, actor, action, targetType, targetId, changes, reason);
  }

  public async listAudit(query: AuditQuery) {
    const sql = this.sql;
    const search = query.search ? `%${query.search.replace(/[%_\\]/g, '\\$&')}%` : null;
    const where = sql`
      where true
      ${query.targetType ? sql`and target_type = ${query.targetType}` : sql``}
      ${query.targetId ? sql`and target_id = ${query.targetId}` : sql``}
      ${
        search
          ? sql`and (action ilike ${search} or target_type ilike ${search}
                 or target_id ilike ${search} or coalesce(reason, '') ilike ${search}
                 or coalesce(actor_ip, '') ilike ${search})`
          : sql``
      }`;
    const offset = (query.page - 1) * query.pageSize;
    const [rows, counts] = await Promise.all([
      sql<
        {
          id: string;
          action: string;
          target_type: string;
          target_id: string;
          changes: Record<string, unknown> | string;
          reason: string | null;
          actor_ip: string | null;
          created_at: Date | string;
        }[]
      >`select id::text, action, target_type, target_id, changes, reason, actor_ip, created_at
        from admin_audit_log ${where} order by admin_audit_log.id desc limit ${query.pageSize} offset ${offset}`,
      sql<{ total: number }[]>`select count(*)::int as total from admin_audit_log ${where}`,
    ]);
    return pageOf(
      rows.map((row) => this.mapAuditRow(row)),
      counts[0]?.total ?? 0,
      query.page,
      query.pageSize,
    );
  }

  public async *exportAudit() {
    type AuditExportRow = {
      id: string;
      action: string;
      target_type: string;
      target_id: string;
      changes: Record<string, unknown> | string;
      reason: string | null;
      actor_ip: string | null;
      created_at: Date | string;
    };
    let lastId: string | null = null;
    for (;;) {
      const rows: AuditExportRow[] = await this.sql<AuditExportRow[]>`
        select id::text, action, target_type, target_id, changes, reason, actor_ip, created_at
        from admin_audit_log
        ${lastId !== null ? this.sql`where id < ${lastId}::bigint` : this.sql``}
        order by id desc
        limit ${EXPORT_BATCH_SIZE}`;
      if (rows.length === 0) return;
      yield rows.map((row) => this.mapAuditRow(row));
      if (rows.length < EXPORT_BATCH_SIZE) return;
      lastId = rows[rows.length - 1]!.id;
    }
  }

  private mapAuditRow(row: {
    id: string;
    action: string;
    target_type: string;
    target_id: string;
    changes: Record<string, unknown> | string;
    reason: string | null;
    actor_ip: string | null;
    created_at: Date | string;
  }) {
    return {
      id: safeNumber(row.id),
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      changes:
        typeof row.changes === 'string'
          ? (JSON.parse(row.changes) as Record<string, unknown>)
          : row.changes,
      reason: row.reason,
      actorIp: row.actor_ip,
      createdAt: iso(row.created_at),
    };
  }

  private actorLabel(actor: AdminActor): string | null {
    if (actor.ip) {
      return actor.name ? `${actor.ip} · ${actor.name}`.slice(0, 64) : actor.ip.slice(0, 64);
    }
    return actor.name ? actor.name.slice(0, 64) : null;
  }

  private async audit(
    db: Db,
    actor: AdminActor,
    action: string,
    targetType: string,
    targetId: string,
    changes: Record<string, unknown>,
    reason?: string,
  ) {
    const label = this.actorLabel(actor);
    await db`
      insert into admin_audit_log (action, target_type, target_id, changes, reason, actor_ip)
      values (${action}, ${targetType}, ${targetId}, ${JSON.stringify(changes)}::jsonb,
              ${reason && reason.length > 0 ? reason : null}, ${label})`;
  }

  private async gameEvent(
    db: Db,
    aquariumId: string,
    fishId: string,
    eventType: string,
    payload: Record<string, unknown>,
  ) {
    await db`
      insert into game_events (aquarium_id, fish_id, event_type, payload)
      values (${aquariumId}::uuid, ${fishId}::uuid, ${eventType}, ${JSON.stringify(payload)}::jsonb)`;
  }
}
