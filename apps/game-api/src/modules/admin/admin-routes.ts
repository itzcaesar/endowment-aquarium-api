import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Sql } from 'postgres';
import { z } from 'zod';

import type { DonorDirectory } from '../endowment/donor-directory.js';
import { createWebhookSignature } from '../webhooks/signature-service.js';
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
  mockSimulateSchema,
  resyncSchema,
  syncNikSchema,
  webhookListQuerySchema,
  webhookReplaySchema,
} from './admin-schemas.js';
import { AdminService } from './admin-service.js';
import { CSV_BOM, csvLine } from './csv.js';
import type { AdminEventBus } from '../dashboard/admin-events.js';

interface AdminRouteOptions {
  sql: Sql | null;
  store: AppStore;
  donorDirectory: DonorDirectory;
  adminToken: string | undefined;
  endowmentApiBaseUrl: string;
  endowmentApiTicket: string;
  webhookSecret: string;
  eventBus?: AdminEventBus;
}

const idParams = z.object({ id: z.uuid() });
const hidden = { schema: { hide: true } };
// Writes get a tighter per-IP budget than the dashboard's read polling.
const writeLimit = { ...hidden, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };
const exportLimit = { ...hidden, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } };

async function* streamCsvRows<T>(
  headers: string[],
  batches: AsyncIterable<T[]>,
  mapRow: (row: T) => unknown[],
  onComplete: (rowCount: number) => Promise<void>,
): AsyncGenerator<string> {
  yield `${CSV_BOM}${csvLine(headers)}`;
  let count = 0;
  for await (const batch of batches) {
    let chunk = '';
    for (const row of batch) {
      chunk += csvLine(mapRow(row));
      count += 1;
    }
    if (chunk) yield chunk;
  }
  await onComplete(count);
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
            .replace(/[^\p{L}\p{N} ._@-]/gu, '')
            .slice(0, 48) || null
        : null;
    return { ip: request.ip ?? null, name };
  };
  const id = (request: FastifyRequest) => parseInput(idParams, request.params).id;
  const notifyMutation = (type: string, reason?: string) => {
    options.store.invalidateStatsCache?.();
    options.eventBus?.emit(type, reason);
  };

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
    const created = await admin.createFish(input, actor(request), new Date());
    notifyMutation('fish.created');
    reply.code(201);
    return successEnvelope(request.id, created);
  });

  app.post('/api/v1/admin/fish/batch', writeLimit, async (request) => {
    const admin = guard(request);
    const input = parseInput(fishBatchSchema, request.body);
    const updated = await admin.batchUpdateFish(input, actor(request), new Date());
    notifyMutation(`fish.batch.${input.action}`);
    return successEnvelope(request.id, updated);
  });

  app.patch('/api/v1/admin/fish/:id', writeLimit, async (request) => {
    const admin = guard(request);
    const input = parseInput(fishUpdateSchema, request.body);
    const updated = await admin.updateFish(id(request), input, actor(request), new Date());
    notifyMutation('fish.updated');
    return successEnvelope(request.id, updated);
  });

  app.get('/api/v1/admin/fish/:id/history', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(request.id, { items: await admin.fishHistory(id(request)) });
  });

  // Streams full datasets with keyset pagination; recorded in the audit log.
  app.get('/api/v1/admin/export/:kind', exportLimit, async (request, reply) => {
    const admin = guard(request);
    const { kind } = parseInput(
      z.object({
        kind: z.enum(['donors.csv', 'fish.csv', 'donations.csv', 'webhooks.csv', 'audit.csv']),
      }),
      request.params,
    );
    const stamp = new Date().toISOString().slice(0, 10);
    const requestActor = actor(request);
    const onComplete = (rows: number) =>
      admin.recordAudit(requestActor, `export.${kind.replace('.csv', '')}`, 'export', kind, {
        rows,
      });

    let stream: AsyncGenerator<string>;
    if (kind === 'donors.csv') {
      stream = streamCsvRows(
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
        admin.exportDonors(),
        (d) => [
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
        ],
        onComplete,
      );
    } else if (kind === 'fish.csv') {
      const now = new Date();
      stream = streamCsvRows(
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
        admin.exportFish(now),
        (f) => [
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
        ],
        onComplete,
      );
    } else if (kind === 'donations.csv') {
      stream = streamCsvRows(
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
        admin.exportDonations(),
        (r) => [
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
        ],
        onComplete,
      );
    } else if (kind === 'webhooks.csv') {
      stream = streamCsvRows(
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
        admin.exportWebhooks(),
        (w) => [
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
        ],
        onComplete,
      );
    } else {
      stream = streamCsvRows(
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
        admin.exportAudit(),
        (entry) => [
          entry.id,
          entry.action,
          entry.targetType,
          entry.targetId,
          JSON.stringify(entry.changes),
          entry.reason,
          entry.actorIp,
          entry.createdAt,
        ],
        onComplete,
      );
    }

    reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header(
        'content-disposition',
        `attachment; filename="aquarium-${kind.replace('.csv', '')}-${stamp}.csv"`,
      );
    return reply.send(Readable.from(stream));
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
    const updated = await admin.updateDonor(id(request), input, actor(request), new Date());
    notifyMutation('donor.updated');
    return successEnvelope(request.id, updated);
  });

  app.patch('/api/v1/admin/donors/:id/inventory', writeLimit, async (request) => {
    const admin = guard(request);
    const input = parseInput(inventoryUpdateSchema, request.body);
    const updated = await admin.updateInventory(id(request), input, actor(request), new Date());
    notifyMutation('inventory.updated');
    return successEnvelope(request.id, updated);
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
    notifyMutation('donor.synced');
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
    notifyMutation('donor.resynced');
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

  app.post('/api/v1/admin/webhooks/:id/replay', writeLimit, async (request) => {
    const admin = guard(request);
    const input = parseInput(webhookReplaySchema, request.body ?? {});
    const replayed = await admin.replayWebhook(
      id(request),
      input,
      options.store,
      actor(request),
      new Date(),
    );
    notifyMutation('webhook.replayed', replayed.webhook?.eventType ?? 'replay');
    return successEnvelope(request.id, replayed);
  });

  app.post('/api/v1/admin/mock/simulate', writeLimit, async (request) => {
    const admin = guard(request);
    const host = new URL(options.endowmentApiBaseUrl).host;
    if (!/(?:^|\.)mock|localhost|127\.0\.0\.1/i.test(host)) {
      throw new AppError(
        403,
        'MOCK_MODE_REQUIRED',
        'Simulator hanya tersedia di mode Mock Endowment',
      );
    }
    const input = parseInput(mockSimulateSchema, request.body);
    const base = options.endowmentApiBaseUrl.replace(/\/$/, '');
    const ticketHeaders = {
      'content-type': 'application/json',
      authorization: `Bearer ${options.endowmentApiTicket}`,
    };

    const callMock = async (path: string, body?: unknown) => {
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: ticketHeaders,
        body: body !== undefined ? JSON.stringify(body) : JSON.stringify({}),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await response.json().catch(() => null)) as {
        data?: {
          donationId?: string;
          eventId?: string;
          delivery?: { statusCode?: number; responseBody?: unknown };
        };
        error?: { code?: string; message?: string };
      } | null;
      if (!response.ok) {
        throw new AppError(
          response.status >= 400 && response.status < 500 ? response.status : 502,
          json?.error?.code ?? 'MOCK_SIMULATION_FAILED',
          json?.error?.message ?? 'Simulator gagal memanggil Mock Endowment API',
        );
      }
      return json?.data ?? null;
    };

    const suffix = randomUUID().slice(0, 8);
    const extId = input.donorExternalId ?? `sim-donor-${suffix}`;
    const donorName = input.donorName ?? 'Simulasi Donatur Tel-U';
    const donorEmail = input.email ?? `sim.${suffix}@telkomuniversity.ac.id`;
    const showName = input.showName ?? true;
    const nowIso = new Date().toISOString();
    const timestamp = String(Math.floor(Date.now() / 1000));

    let resultSummary: Record<string, unknown>;
    if (input.scenario === 'invalid_signature') {
      const eventId = `evt-sim-invalid-${suffix}`;
      const rawBody = JSON.stringify({
        eventId,
        eventType: 'donation.confirmed',
        occurredAt: nowIso,
        data: {
          donationId: input.donationId ?? `don-sim-invalid-${suffix}`,
          donor: { externalId: extId, name: donorName, email: donorEmail, showName },
          amount: input.amount ?? 1_000_000,
          currency: 'IDR',
          status: 'CONFIRMED',
          donatedAt: nowIso,
        },
      });
      const injected = await app.inject({
        method: 'POST',
        url: '/webhooks/v1/endowment',
        headers: {
          'content-type': 'application/json',
          'x-endowment-signature':
            'deadbeef0000111122223333444455556666777788889999aaaabbbbccccdddd',
          'x-endowment-event-id': eventId,
          'x-endowment-timestamp': timestamp,
        },
        payload: rawBody,
      });
      resultSummary = {
        scenario: input.scenario,
        eventId,
        statusCode: injected.statusCode,
        delivery: injected.json(),
      };
    } else if (input.scenario === 'donation_refunded') {
      const amount = input.amount ?? 1_000_000;
      let targetDonationId = input.donationId;
      let refunded: unknown = null;
      if (!targetDonationId) {
        const created = await callMock('/mock/v1/donations', {
          donorExternalId: extId,
          donorName,
          donorEmail,
          showName,
          amount,
          currency: 'IDR',
        });
        targetDonationId = created?.donationId;
      }
      if (targetDonationId) {
        try {
          refunded = await callMock(
            `/mock/v1/donations/${encodeURIComponent(targetDonationId)}/refund`,
          );
        } catch {
          const eventId = `evt-sim-refund-${suffix}`;
          const rawBody = JSON.stringify({
            eventId,
            eventType: 'donation.refunded',
            occurredAt: nowIso,
            data: {
              donationId: targetDonationId,
              status: 'REFUNDED',
            },
          });
          const injected = await app.inject({
            method: 'POST',
            url: '/webhooks/v1/endowment',
            headers: {
              'content-type': 'application/json',
              'x-endowment-signature': createWebhookSignature(
                rawBody,
                timestamp,
                options.webhookSecret,
              ),
              'x-endowment-event-id': eventId,
              'x-endowment-timestamp': timestamp,
            },
            payload: rawBody,
          });
          refunded = {
            eventId,
            delivery: { statusCode: injected.statusCode, responseBody: injected.json() },
          };
        }
      }
      resultSummary = { scenario: input.scenario, donationId: targetDonationId, result: refunded };
    } else {
      const amount =
        input.amount ??
        (input.scenario === 'below_min_tier'
          ? 10_000
          : input.scenario === 'tier_upgrade'
            ? 6_000_000
            : 1_000_000);
      const data = await callMock('/mock/v1/donations', {
        donorExternalId: extId,
        donorName,
        donorEmail,
        showName,
        amount,
        currency: 'IDR',
      });
      resultSummary = {
        scenario: input.scenario,
        donationId: data?.donationId ?? null,
        eventId: data?.eventId ?? null,
        delivery: data?.delivery ?? null,
      };
    }

    await admin.recordAudit(
      actor(request),
      'mock.simulate',
      'webhook',
      String(resultSummary.eventId ?? resultSummary.donationId ?? input.scenario),
      resultSummary,
      `Mock simulator: ${input.scenario}`,
    );
    notifyMutation('mock.simulated', input.scenario);
    return successEnvelope(request.id, resultSummary);
  });

  app.get('/api/v1/admin/audit', hidden, async (request) => {
    const admin = guard(request);
    return successEnvelope(
      request.id,
      await admin.listAudit(parseInput(auditQuerySchema, request.query)),
    );
  });
}
