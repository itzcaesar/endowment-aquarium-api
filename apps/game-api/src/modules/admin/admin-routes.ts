import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Sql } from 'postgres';
import { z } from 'zod';

import type { DonorDirectory } from '../endowment/donor-directory.js';
import { AppError } from '../../shared/errors.js';
import { successEnvelope } from '../../shared/envelope.js';
import { parseInput } from '../../shared/validation.js';
import type { AppStore } from '../../store/types.js';
import { requireAdmin } from './admin-auth.js';
import {
  auditQuerySchema,
  donationListQuerySchema,
  donorListQuerySchema,
  donorUpdateSchema,
  fishBatchSchema,
  fishCreateSchema,
  fishListQuerySchema,
  fishUpdateSchema,
  inventoryUpdateSchema,
  resyncSchema,
  syncNikSchema,
  webhookListQuerySchema,
} from './admin-schemas.js';
import { AdminService } from './admin-service.js';
import { toCsv } from './csv.js';

interface AdminRouteOptions {
  sql: Sql | null;
  store: AppStore;
  donorDirectory: DonorDirectory;
  adminToken: string | undefined;
}

const idParams = z.object({ id: z.uuid() });
const hidden = { schema: { hide: true } };
// Writes get a tighter per-IP budget than the dashboard's read polling.
const writeLimit = { ...hidden, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };

/** Reads every page so exports are complete, not silently capped. */
async function collectAll<T>(
  fetchPage: (page: number) => Promise<{ items: T[]; pageCount: number }>,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const result = await fetchPage(page);
    items.push(...result.items);
    if (page >= result.pageCount) return items;
  }
}

export async function registerAdminRoutes(
  app: FastifyInstance,
  options: AdminRouteOptions,
): Promise<void> {
  const service = options.sql ? new AdminService(options.sql) : null;

  const guard = (request: FastifyRequest): AdminService => {
    requireAdmin(request, options.adminToken);
    if (!service) {
      throw new AppError(503, 'ADMIN_REQUIRES_DATABASE', 'Admin hanya tersedia dengan PostgreSQL');
    }
    return service;
  };
  const actor = (request: FastifyRequest) => {
    const rawName = request.headers['x-admin-actor'];
    const name =
      typeof rawName === 'string'
        ? rawName
            .trim()
            .replace(/[^\p{L}\p{N} ._-]/gu, '')
            .slice(0, 32) || null
        : null;
    return { ip: request.ip ?? null, name };
  };
  const id = (request: FastifyRequest) => parseInput(idParams, request.params).id;

  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/v1/admin/')) reply.header('cache-control', 'no-store');
  });

  app.get('/api/v1/admin/catalog', hidden, async (request) =>
    successEnvelope(request.id, await guard(request).catalog()),
  );

  app.get('/api/v1/admin/fish', hidden, async (request) => {
    const admin = guard(request);
    const query = parseInput(fishListQuerySchema, request.query);
    return successEnvelope(request.id, await admin.listFish(query, new Date()));
  });

  app.get('/api/v1/admin/fish/:id', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(request.id, await admin.getFish(id(request), new Date()));
  });

  app.post('/api/v1/admin/fish', writeLimit, async (request, reply) => {
    const admin = guard(request);
    const input = parseInput(fishCreateSchema, request.body);
    reply.code(201);
    return successEnvelope(request.id, await admin.createFish(input, actor(request), new Date()));
  });

  app.post('/api/v1/admin/fish/batch', writeLimit, async (request) => {
    const admin = guard(request);
    const input = parseInput(fishBatchSchema, request.body);
    return successEnvelope(
      request.id,
      await admin.batchUpdateFish(input, actor(request), new Date()),
    );
  });

  app.patch('/api/v1/admin/fish/:id', writeLimit, async (request) => {
    const admin = guard(request);
    const input = parseInput(fishUpdateSchema, request.body);
    return successEnvelope(
      request.id,
      await admin.updateFish(id(request), input, actor(request), new Date()),
    );
  });

  app.get('/api/v1/admin/fish/:id/history', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(request.id, { items: await admin.fishHistory(id(request)) });
  });

  // Exports the full dataset including sensitive donor fields; recorded in the audit log.
  app.get('/api/v1/admin/export/:kind', writeLimit, async (request, reply) => {
    const admin = guard(request);
    const { kind } = parseInput(
      z.object({
        kind: z.enum(['donors.csv', 'fish.csv', 'donations.csv', 'webhooks.csv', 'audit.csv']),
      }),
      request.params,
    );
    const stamp = new Date().toISOString().slice(0, 10);
    let csv: string;
    let count: number;
    if (kind === 'donors.csv') {
      const page = {
        items: await collectAll((p) =>
          admin.listDonors({ page: p, pageSize: 1_000, source: 'all', sort: 'newest' }),
        ),
      };
      count = page.items.length;
      csv = toCsv(
        [
          'id',
          'external_id',
          'nik',
          'name',
          'email',
          'source',
          'show_name_publicly',
          'total_donation_idr',
          'tier',
          'aquarium_id',
          'public_slug',
          'aquarium_name',
          'active_fish',
          'points',
          'donation_points_granted',
          'owned_accessories',
          'last_synced_at',
          'created_at',
          'updated_at',
        ],
        page.items.map((d) => [
          d.id,
          d.externalId,
          d.nik,
          d.name,
          d.email,
          d.source,
          d.showNamePublicly,
          d.totalDonation,
          d.tierCode,
          d.aquariumId,
          d.publicSlug,
          d.aquariumName,
          d.activeFish,
          d.points,
          d.donationPointsGranted,
          d.ownedAccessories.join('|'),
          d.lastSyncedAt,
          d.createdAt,
          d.updatedAt,
        ]),
      );
    } else if (kind === 'fish.csv') {
      const now = new Date();
      const page = {
        items: await collectAll((p) =>
          admin.listFish(
            { page: p, pageSize: 1_000, status: 'all', source: 'all', mood: 'all' },
            now,
          ),
        ),
      };
      count = page.items.length;
      csv = toCsv(
        [
          'id',
          'aquarium_id',
          'public_slug',
          'donation_id',
          'source',
          'display_name',
          'species',
          'species_name',
          'asset_code',
          'tier',
          'color',
          'accessory',
          'hunger',
          'mood',
          'active',
          'deactivated_reason',
          'last_fed_at',
          'donor_id',
          'donor_external_id',
          'donor_nik',
          'donor_name',
          'donor_email',
          'created_at',
          'updated_at',
        ],
        page.items.map((f) => [
          f.id,
          f.aquariumId,
          f.publicSlug,
          f.donationId,
          f.sourceCode,
          f.displayName,
          f.species.code,
          f.species.name,
          f.assetCode,
          f.tierCode,
          f.colorCode,
          f.accessoryCode,
          f.hunger,
          f.mood,
          f.isActive,
          f.deactivatedReason,
          f.lastFedAt,
          f.donor.id,
          f.donor.externalId,
          f.donor.nik,
          f.donor.name,
          f.donor.email,
          f.createdAt,
          f.updatedAt,
        ]),
      );
    } else if (kind === 'donations.csv') {
      const items = await collectAll((p) =>
        admin.listDonations({ page: p, pageSize: 1_000, status: 'all', source: 'all' }),
      );
      count = items.length;
      csv = toCsv(
        [
          'id',
          'donor_id',
          'donor_external_id',
          'donor_nik',
          'donor_name',
          'donor_email',
          'webhook_event_id',
          'source',
          'external_donation_id',
          'amount_idr',
          'currency',
          'status',
          'donated_at',
          'created_at',
          'updated_at',
        ],
        items.map((r) => [
          r.id,
          r.donorId,
          r.donorExternalId,
          r.donorNik,
          r.donorName,
          r.donorEmail,
          r.webhookEventId,
          r.source,
          r.externalDonationId,
          r.amount,
          r.currency,
          r.status,
          r.donatedAt,
          r.createdAt,
          r.updatedAt,
        ]),
      );
    } else if (kind === 'webhooks.csv') {
      const items = await collectAll((p) =>
        admin.listWebhooks({ page: p, pageSize: 1_000, status: 'all' }),
      );
      count = items.length;
      csv = toCsv(
        [
          'id',
          'source',
          'external_event_id',
          'event_type',
          'signature_valid',
          'status',
          'processing_attempts',
          'error_message',
          'payload_json',
          'received_at',
          'processed_at',
        ],
        items.map((w) => [
          w.id,
          w.source,
          w.externalEventId,
          w.eventType,
          w.signatureValid,
          w.status,
          w.processingAttempts,
          w.errorMessage,
          JSON.stringify(w.payload),
          w.receivedAt,
          w.processedAt,
        ]),
      );
    } else {
      const items = await collectAll((p) => admin.listAudit({ page: p, pageSize: 1_000 }));
      count = items.length;
      csv = toCsv(
        [
          'id',
          'action',
          'target_type',
          'target_id',
          'changes_json',
          'reason',
          'actor',
          'created_at',
        ],
        items.map((entry) => [
          entry.id,
          entry.action,
          entry.targetType,
          entry.targetId,
          JSON.stringify(entry.changes),
          entry.reason,
          entry.actorIp,
          entry.createdAt,
        ]),
      );
    }
    await admin.recordAudit(actor(request), `export.${kind.replace('.csv', '')}`, 'export', kind, {
      rows: count,
    });
    reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header(
        'content-disposition',
        `attachment; filename="aquarium-${kind.replace('.csv', '')}-${stamp}.csv"`,
      );
    return csv;
  });

  app.get('/api/v1/admin/donors', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(
      request.id,
      await admin.listDonors(parseInput(donorListQuerySchema, request.query)),
    );
  });

  app.get('/api/v1/admin/donors/:id', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(request.id, await admin.getDonor(id(request), new Date()));
  });

  app.patch('/api/v1/admin/donors/:id', writeLimit, async (request) => {
    const admin = guard(request);
    const input = parseInput(donorUpdateSchema, request.body);
    return successEnvelope(
      request.id,
      await admin.updateDonor(id(request), input, actor(request), new Date()),
    );
  });

  app.patch('/api/v1/admin/donors/:id/inventory', writeLimit, async (request) => {
    const admin = guard(request);
    const input = parseInput(inventoryUpdateSchema, request.body);
    return successEnvelope(
      request.id,
      await admin.updateInventory(id(request), input, actor(request), new Date()),
    );
  });

  app.post('/api/v1/admin/donors/sync-nik', writeLimit, async (request) => {
    const admin = guard(request);
    const { nik, reason } = parseInput(syncNikSchema, request.body);
    const endowment = await options.donorDirectory.findByNik(nik);
    const synced = await options.store.syncDonor(endowment, new Date());
    await admin.recordAudit(
      actor(request),
      'donor.sync_nik',
      'donor',
      synced.donorId,
      { totalDonation: synced.totalDonation, tierCode: synced.tierCode },
      reason,
    );
    return successEnvelope(request.id, await admin.getDonor(synced.donorId, new Date()));
  });

  app.post('/api/v1/admin/donors/:id/resync', writeLimit, async (request) => {
    const admin = guard(request);
    const { reason } = parseInput(resyncSchema, request.body ?? {});
    const donorId = id(request);
    const nik = await admin.donorNik(donorId);
    const endowment = await options.donorDirectory.findByNik(nik);
    const synced = await options.store.syncDonor(endowment, new Date());
    await admin.recordAudit(
      actor(request),
      'donor.resync',
      'donor',
      donorId,
      { totalDonation: synced.totalDonation, tierCode: synced.tierCode },
      reason,
    );
    return successEnvelope(request.id, await admin.getDonor(donorId, new Date()));
  });

  app.get('/api/v1/admin/donations', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(
      request.id,
      await admin.listDonations(parseInput(donationListQuerySchema, request.query)),
    );
  });

  app.get('/api/v1/admin/webhooks', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(
      request.id,
      await admin.listWebhooks(parseInput(webhookListQuerySchema, request.query)),
    );
  });

  app.get('/api/v1/admin/audit', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(
      request.id,
      await admin.listAudit(parseInput(auditQuerySchema, request.query)),
    );
  });
}
