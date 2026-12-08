import { randomUUID } from 'node:crypto';

import {
  appearanceInputSchema,
  authNikDataSchema,
  authNikInputSchema,
  bigAquariumQuerySchema,
  bigAquariumSchema,
  endowmentWebhookSchema,
  errorEnvelopeSchema,
  eventsQuerySchema,
  gameEventsPageSchema,
  inventoryPurchaseInputSchema,
  inventorySchema,
  inventoryUpdateInputSchema,
  personalAquariumSchema,
  personalFishSchema,
  publicAquariumSchema,
  successEnvelopeSchema,
} from '@telu/contracts';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import scalarApiReference from '@scalar/fastify-api-reference';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import rawBody from 'fastify-raw-body';
import { z } from 'zod';

import type { GameApiConfig } from './config/environment.js';
import { createDatabaseConnection } from './db/client.js';
import { documentedResponse, errorExamples, responseExamples } from './openapi/examples.js';
import { PostgresStore } from './store/postgres-store.js';
import type { AppStore } from './store/types.js';
import { hashAccessToken, bearerToken, generateAccessToken } from './modules/auth/token-service.js';
import { registerAdminRoutes } from './modules/admin/admin-routes.js';
import { AdminEventBus } from './modules/dashboard/admin-events.js';
import { registerDashboard } from './modules/dashboard/dashboard-routes.js';
import {
  HttpDonorDirectory,
  InstrumentedDonorDirectory,
  type DonorDirectory,
} from './modules/endowment/donor-directory.js';
import { PostgresLookupHistory } from './modules/endowment/lookup-history.js';
import { verifyWebhookSignature } from './modules/webhooks/signature-service.js';
import { AppError, safeErrorCode } from './shared/errors.js';
import { errorEnvelope, successEnvelope } from './shared/envelope.js';
import { jsonSchema, parseInput } from './shared/validation.js';

interface AppOptions {
  config: GameApiConfig;
  store?: AppStore;
  donorDirectory?: DonorDirectory;
}

const healthDataSchema = z.object({ status: z.literal('ok') });
const metaDataSchema = z.object({
  apiVersion: z.literal('1.0'),
  schemaVersion: z.literal('1.0'),
  service: z.literal('tel-u-endowment-aquarium'),
});
const authExchangeDataSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresAt: z.iso.datetime().nullable(),
});
const webhookAcceptedDataSchema = z.object({
  accepted: z.literal(true),
  duplicate: z.boolean(),
  eventId: z.string(),
});
const feedDataSchema = z.object({
  fish: personalFishSchema,
  nextFeedAt: z.iso.datetime(),
});
const appearanceDataSchema = z.object({ fish: personalFishSchema });

const fishIdParamsSchema = z.object({ fishId: z.uuid() }).strict();
const publicSlugParamsSchema = z.object({ publicSlug: z.string().trim().min(1).max(120) }).strict();
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

class SlidingWindowLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  public constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  public isLimited(key: string, now = Date.now()): boolean {
    const entry = this.buckets.get(key);
    return Boolean(entry && entry.resetAt > now && entry.count >= this.maxRequests);
  }

  public hit(key: string, now = Date.now()): boolean {
    const entry = this.buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      if (this.buckets.size >= this.maxKeys) {
        const oldest = this.buckets.keys().next().value;
        if (oldest !== undefined) this.buckets.delete(oldest);
      }
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return false;
    }
    entry.count += 1;
    return entry.count > this.maxRequests;
  }

  public reset(key: string): void {
    this.buckets.delete(key);
  }
}

function rawBodyText(request: FastifyRequest): string {
  if (!request.rawBody) {
    throw new AppError(400, 'RAW_BODY_UNAVAILABLE', 'Raw webhook body tidak tersedia');
  }
  return request.rawBody.toString('utf8');
}

async function authenticatedDonor(request: FastifyRequest, store: AppStore): Promise<string> {
  const token = bearerToken(request.headers.authorization);
  const authenticated = await store.authenticateToken(hashAccessToken(token), new Date());
  if (!authenticated) throw new AppError(401, 'INVALID_ACCESS_TOKEN', 'Access token tidak valid');
  return authenticated.donorId;
}

export async function createApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: options.config.logLevel,
      redact: [
        'req.headers.authorization',
        'req.headers.x-endowment-signature',
        'req.headers["x-admin-token"]',
      ],
    },
    trustProxy: options.config.trustProxy ?? ['127.0.0.1', '::1'],
    connectionTimeout: 10_000,
    keepAliveTimeout: 30_000,
    requestTimeout: 30_000,
    bodyLimit: 1_048_576,
    genReqId: (request) => {
      const supplied = request.headers['x-request-id'];
      return typeof supplied === 'string' && SAFE_REQUEST_ID.test(supplied)
        ? supplied
        : randomUUID();
    },
  });
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_request, body, done) => {
      if (typeof body !== 'string' || body.length === 0) {
        done(null, {});
        return;
      }
      done(null, Object.fromEntries(new URLSearchParams(body)));
    },
  );

  const nikLimiter = new SlidingWindowLimiter(10, 60_000);
  const webhookFailureLimiter = new SlidingWindowLimiter(20, 60_000);

  const connection = options.store
    ? null
    : createDatabaseConnection(options.config.databaseUrl, {
        prepare: options.config.databasePreparedStatements,
      });
  const store = options.store ?? new PostgresStore(connection!);
  const adminEventBus = new AdminEventBus();
  const notifyDashboard = (type: string, reason?: string) => {
    store.invalidateStatsCache?.();
    adminEventBus.emit(type, reason);
  };
  const donorDirectory = new InstrumentedDonorDirectory(
    options.donorDirectory ??
      new HttpDonorDirectory({
        baseUrl: options.config.endowmentApiBaseUrl,
        ticket: options.config.endowmentApiTicket,
        timeoutMs: options.config.endowmentApiTimeoutMs,
      }),
    new URL(options.config.endowmentApiBaseUrl).host,
    100,
    connection ? new PostgresLookupHistory(connection.sql) : null,
    (error) => app.log.warn({ err: error }, 'Failed to persist Endowment lookup metric'),
  );
  try {
    await donorDirectory.hydrate();
  } catch (error) {
    app.log.warn({ err: error }, 'Could not restore Endowment lookup history');
  }
  const errorResponseSchema = jsonSchema(errorEnvelopeSchema);

  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin || options.config.corsOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });
  await app.register(rawBody, {
    field: 'rawBody',
    global: false,
    encoding: false,
    runFirst: true,
  });
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Tel-U Endowment Aquarium API',
        version: '1.0.0',
        description: 'Stable REST contract for the Tel-U Endowment Aquarium Unity client.',
      },
      servers: [{ url: '/' }],
      components: {
        schemas: {
          ErrorEnvelope: errorResponseSchema,
        },
        examples: {
          ErrorEnvelopeExample: {
            summary: 'Stable API error envelope',
            value: {
              schemaVersion: '1.0',
              requestId: 'req_123',
              error: { code: 'FISH_NOT_FOUND', message: 'Fish tidak ditemukan', details: null },
            },
          },
        },
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer' },
        },
      },
    },
  });
  const docsEnabled = options.config.enableApiDocs ?? options.config.nodeEnv !== 'production';
  if (docsEnabled) {
    await app.register(scalarApiReference, {
      routePrefix: '/docs',
      configuration: {
        pageTitle: 'Tel-U Endowment Aquarium API',
        spec: { url: '/openapi.json' },
      },
    });
  }

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('x-permitted-cross-domain-policies', 'none');
    if (options.config.nodeEnv === 'production') {
      reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }
  });

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send(errorEnvelope(request.id, 'ROUTE_NOT_FOUND', 'Route tidak ditemukan'));
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      reply
        .code(error.statusCode)
        .send(errorEnvelope(request.id, error.code, error.message, error.details));
      return;
    }
    if (
      error !== null &&
      typeof error === 'object' &&
      'validation' in error &&
      Array.isArray(error.validation)
    ) {
      reply
        .code(400)
        .send(errorEnvelope(request.id, 'VALIDATION_ERROR', 'Input tidak valid', error.validation));
      return;
    }
    if (error !== null && typeof error === 'object' && 'statusCode' in error) {
      const statusCode = error.statusCode;
      if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
        const fastifyCode = 'code' in error && typeof error.code === 'string' ? error.code : '';
        const code =
          fastifyCode === 'FST_ERR_CTP_INVALID_MEDIA_TYPE'
            ? 'UNSUPPORTED_MEDIA_TYPE'
            : 'REQUEST_ERROR';
        const message =
          code === 'UNSUPPORTED_MEDIA_TYPE'
            ? 'Content-Type tidak didukung'
            : 'Request tidak dapat diproses';
        reply.code(statusCode).send(errorEnvelope(request.id, code, message));
        return;
      }
    }
    request.log.error({ err: error, errorCode: safeErrorCode(error) }, 'Unhandled request error');
    reply
      .code(500)
      .send(errorEnvelope(request.id, 'INTERNAL_SERVER_ERROR', 'Terjadi kesalahan internal'));
  });

  if (docsEnabled) {
    app.get('/openapi.json', async () => app.swagger());
  }

  await registerDashboard(app, {
    store,
    donorDirectory,
    adminToken: options.config.adminDashboardToken,
    eventBus: adminEventBus,
  });
  await registerAdminRoutes(app, {
    sql: connection?.sql ?? null,
    store,
    donorDirectory,
    adminToken: options.config.adminDashboardToken,
    endowmentApiBaseUrl: options.config.endowmentApiBaseUrl,
    endowmentApiTicket: options.config.endowmentApiTicket,
    webhookSecret: options.config.webhookSecret,
    eventBus: adminEventBus,
  });

  app.get(
    '/api/v1/health',
    {
      config: { rateLimit: false },
      schema: {
        tags: ['health'],
        response: {
          200: documentedResponse(
            successEnvelopeSchema(healthDataSchema),
            responseExamples.health,
            'The GAME API is available.',
          ),
          500: documentedResponse(errorEnvelopeSchema, errorExamples.internal),
          503: documentedResponse(errorEnvelopeSchema, errorExamples.databaseUnavailable),
        },
      },
    },
    async (request) => {
      if (connection) {
        try {
          await connection.sql`select 1`;
        } catch (error) {
          request.log.error({ err: error }, 'Health check database ping failed');
          throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database tidak dapat dihubungi');
        }
      }
      return successEnvelope(request.id, { status: 'ok' });
    },
  );

  app.get(
    '/api/v1/meta',
    {
      schema: {
        tags: ['health'],
        response: {
          200: documentedResponse(
            successEnvelopeSchema(metaDataSchema),
            responseExamples.meta,
            'The version and service metadata used by the Unity client.',
          ),
          500: documentedResponse(errorEnvelopeSchema, errorExamples.internal),
        },
      },
    },
    async (request) =>
      successEnvelope(request.id, {
        apiVersion: '1.0',
        schemaVersion: '1.0',
        service: 'tel-u-endowment-aquarium',
      }),
  );

  app.post(
    '/api/v1/auth/exchange',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags: ['auth'],
        body: jsonSchema(z.object({ token: z.string().min(1) }).strict()),
        response: {
          200: documentedResponse(
            successEnvelopeSchema(authExchangeDataSchema),
            responseExamples.authExchange,
            'The opaque token can be used as a Bearer token for personal GAME API routes.',
          ),
          400: documentedResponse(errorEnvelopeSchema, errorExamples.validation),
          401: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.authenticationRequired,
            ...errorExamples.invalidToken,
          ]),
        },
      },
    },
    async (request) => {
      const body = parseInput(z.object({ token: z.string().min(1) }).strict(), request.body);
      const authenticated = await store.authenticateToken(hashAccessToken(body.token), new Date());
      if (!authenticated)
        throw new AppError(401, 'INVALID_ACCESS_TOKEN', 'Access token tidak valid');
      return successEnvelope(request.id, {
        accessToken: body.token,
        tokenType: 'Bearer',
        expiresAt: authenticated.expiresAt?.toISOString() ?? null,
      });
    },
  );

  app.post(
    '/api/v1/auth/nik',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['auth'],
        body: jsonSchema(authNikInputSchema),
        response: {
          200: documentedResponse(
            successEnvelopeSchema(authNikDataSchema),
            responseExamples.authNik,
            'The donor is looked up from the Endowment API by NIK, cached locally, and issued a GAME API bearer token.',
          ),
          400: documentedResponse(errorEnvelopeSchema, errorExamples.validation),
          404: documentedResponse(errorEnvelopeSchema, errorExamples.donorNotFound),
          502: documentedResponse(errorEnvelopeSchema, errorExamples.endowmentAuthFailed),
          503: documentedResponse(errorEnvelopeSchema, errorExamples.endowmentUnavailable),
        },
      },
    },
    async (request) => {
      const { nik } = parseInput(authNikInputSchema, request.body);
      if (nikLimiter.hit(nik)) {
        throw new AppError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan login untuk NIK ini');
      }
      if (options.config.authNikAssertionSecret) {
        const assertion = request.headers['x-endowment-assertion'];
        const dotIndex = typeof assertion === 'string' ? assertion.indexOf('.') : -1;
        const timestamp =
          typeof assertion === 'string' && dotIndex > 0 ? assertion.slice(0, dotIndex) : '';
        const signature =
          typeof assertion === 'string' && dotIndex > 0 ? assertion.slice(dotIndex + 1) : '';
        if (
          !timestamp ||
          !signature ||
          !verifyWebhookSignature({
            rawBody: nik,
            timestamp,
            signature,
            secret: options.config.authNikAssertionSecret,
            toleranceSeconds: options.config.webhookTimestampToleranceSeconds,
          })
        ) {
          throw new AppError(
            401,
            'INVALID_ASSERTION',
            'Assertion autentikasi Endowment tidak valid',
          );
        }
      }
      const donor = await donorDirectory.findByNik(nik);
      const synced = await store.syncDonor(donor, new Date());
      const rawToken = generateAccessToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await store.issueAccessTokenForDonor(synced.donorId, hashAccessToken(rawToken), expiresAt);
      notifyDashboard('auth.nik');
      return successEnvelope(request.id, {
        accessToken: rawToken,
        tokenType: 'Bearer',
        expiresAt: expiresAt.toISOString(),
        donor: {
          nik: synced.nik,
          name: synced.name,
          tierCode: synced.tierCode,
          totalDonation: synced.totalDonation,
        },
      });
    },
  );

  app.get(
    '/api/v1/me/inventory',
    {
      schema: {
        tags: ['inventory'],
        security: [{ bearerAuth: [] }],
        response: {
          200: documentedResponse(
            successEnvelopeSchema(inventorySchema),
            responseExamples.inventory,
            'Points and accessories owned by the authenticated donor.',
          ),
          401: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.authenticationRequired,
            ...errorExamples.invalidToken,
          ]),
        },
      },
    },
    async (request) =>
      successEnvelope(
        request.id,
        await store.getInventory(await authenticatedDonor(request, store)),
      ),
  );

  app.patch(
    '/api/v1/me/inventory',
    {
      schema: {
        tags: ['inventory'],
        security: [{ bearerAuth: [] }],
        body: jsonSchema(inventoryUpdateInputSchema),
        response: {
          200: documentedResponse(
            successEnvelopeSchema(inventorySchema),
            responseExamples.inventory,
            'Updated points and owned accessories for the authenticated donor.',
          ),
          400: documentedResponse(errorEnvelopeSchema, errorExamples.validation),
          401: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.authenticationRequired,
            ...errorExamples.invalidToken,
          ]),
          409: documentedResponse(errorEnvelopeSchema, errorExamples.insufficientPoints),
        },
      },
    },
    async (request) => {
      const donorId = await authenticatedDonor(request, store);
      const input = parseInput(inventoryUpdateInputSchema, request.body);
      const updated = await store.updateInventory(donorId, input, new Date());
      notifyDashboard('inventory.updated');
      return successEnvelope(request.id, updated);
    },
  );

  app.post(
    '/api/v1/me/inventory/purchase',
    {
      schema: {
        tags: ['inventory'],
        security: [{ bearerAuth: [] }],
        body: jsonSchema(inventoryPurchaseInputSchema),
        response: {
          200: documentedResponse(
            successEnvelopeSchema(inventorySchema),
            responseExamples.inventory,
            'Updated inventory after purchasing an accessory with points.',
          ),
          400: documentedResponse(errorEnvelopeSchema, errorExamples.validation),
          401: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.authenticationRequired,
            ...errorExamples.invalidToken,
          ]),
          409: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.insufficientPoints,
            ...errorExamples.accessoryAlreadyOwned,
          ]),
        },
      },
    },
    async (request) => {
      const donorId = await authenticatedDonor(request, store);
      const input = parseInput(inventoryPurchaseInputSchema, request.body);
      const purchased = await store.purchaseAccessory(donorId, input, new Date());
      notifyDashboard('inventory.purchased');
      return successEnvelope(request.id, purchased);
    },
  );

  app.get(
    '/api/v1/me/aquarium',
    {
      schema: {
        tags: ['aquariums'],
        security: [{ bearerAuth: [] }],
        response: {
          200: documentedResponse(
            successEnvelopeSchema(personalAquariumSchema),
            responseExamples.personalAquarium,
          ),
          401: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.authenticationRequired,
            ...errorExamples.invalidToken,
          ]),
          404: documentedResponse(errorEnvelopeSchema, errorExamples.aquariumNotFound),
        },
      },
    },
    async (request) =>
      successEnvelope(
        request.id,
        await store.getPersonalAquarium(await authenticatedDonor(request, store), new Date()),
      ),
  );

  app.get(
    '/api/v1/aquariums/:publicSlug',
    {
      schema: {
        tags: ['aquariums'],
        response: {
          200: documentedResponse(
            successEnvelopeSchema(publicAquariumSchema),
            responseExamples.publicAquarium,
          ),
          404: documentedResponse(errorEnvelopeSchema, errorExamples.aquariumNotFound),
        },
      },
    },
    async (request) => {
      const { publicSlug } = parseInput(publicSlugParamsSchema, request.params);
      return successEnvelope(request.id, await store.getPublicAquarium(publicSlug, new Date()));
    },
  );

  app.get(
    '/api/v1/big-aquarium',
    {
      schema: {
        tags: ['aquariums'],
        querystring: jsonSchema(bigAquariumQuerySchema),
        response: {
          200: documentedResponse(
            successEnvelopeSchema(bigAquariumSchema),
            responseExamples.bigAquarium,
          ),
          400: documentedResponse(errorEnvelopeSchema, errorExamples.validation),
        },
      },
    },
    async (request, reply) => {
      const query = parseInput(bigAquariumQuerySchema, request.query);
      reply.header('cache-control', 'public, max-age=15, stale-while-revalidate=30');
      return successEnvelope(request.id, await store.getBigAquarium(query.limit, new Date()));
    },
  );

  app.post(
    '/api/v1/me/fish/:fishId/feed',
    {
      schema: {
        tags: ['fish'],
        security: [{ bearerAuth: [] }],
        response: {
          200: documentedResponse(successEnvelopeSchema(feedDataSchema), responseExamples.feed),
          401: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.authenticationRequired,
            ...errorExamples.invalidToken,
          ]),
          403: documentedResponse(errorEnvelopeSchema, errorExamples.accessoryNotOwned),
          404: documentedResponse(errorEnvelopeSchema, errorExamples.fishNotFound),
          409: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.feedingCooldown,
            ...errorExamples.fishInactive,
          ]),
        },
      },
    },
    async (request) => {
      const { fishId } = parseInput(fishIdParamsSchema, request.params);
      const result = await store.feedFish(
        await authenticatedDonor(request, store),
        fishId,
        new Date(),
      );
      notifyDashboard('fish.fed');
      return successEnvelope(request.id, result);
    },
  );

  app.patch(
    '/api/v1/me/fish/:fishId/appearance',
    {
      schema: {
        tags: ['fish'],
        security: [{ bearerAuth: [] }],
        body: jsonSchema(appearanceInputSchema),
        response: {
          200: documentedResponse(
            successEnvelopeSchema(appearanceDataSchema),
            responseExamples.appearance,
          ),
          400: documentedResponse(errorEnvelopeSchema, errorExamples.validation),
          401: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.authenticationRequired,
            ...errorExamples.invalidToken,
          ]),
          403: documentedResponse(errorEnvelopeSchema, errorExamples.accessoryNotOwned),
          404: documentedResponse(errorEnvelopeSchema, errorExamples.fishNotFound),
          409: documentedResponse(errorEnvelopeSchema, errorExamples.fishInactive),
        },
      },
    },
    async (request) => {
      const { fishId } = parseInput(fishIdParamsSchema, request.params);
      const appearance = parseInput(appearanceInputSchema, request.body);
      const result = await store.updateAppearance(
        await authenticatedDonor(request, store),
        fishId,
        appearance,
        new Date(),
      );
      notifyDashboard('fish.appearance');
      return successEnvelope(request.id, result);
    },
  );

  app.get(
    '/api/v1/aquariums/:publicSlug/events',
    {
      schema: {
        tags: ['game-events'],
        querystring: jsonSchema(eventsQuerySchema),
        response: {
          200: documentedResponse(
            successEnvelopeSchema(gameEventsPageSchema),
            responseExamples.events,
          ),
          400: documentedResponse(errorEnvelopeSchema, errorExamples.validation),
          404: documentedResponse(errorEnvelopeSchema, errorExamples.aquariumNotFound),
        },
      },
    },
    async (request) => {
      const { publicSlug } = parseInput(publicSlugParamsSchema, request.params);
      const query = parseInput(eventsQuerySchema, request.query);
      return successEnvelope(
        request.id,
        await store.getEvents(publicSlug, query.after, query.limit),
      );
    },
  );

  app.post(
    '/webhooks/v1/endowment',
    {
      // HMAC-authenticated server-to-server traffic: allow high bursts while capping unbounded floods.
      config: { rawBody: true, rateLimit: { max: 600, timeWindow: '1 minute' } },
      schema: {
        tags: ['webhooks'],
        headers: {
          type: 'object',
          required: ['x-endowment-signature', 'x-endowment-event-id', 'x-endowment-timestamp'],
          properties: {
            'x-endowment-signature': { type: 'string' },
            'x-endowment-event-id': { type: 'string' },
            'x-endowment-timestamp': { type: 'string' },
          },
        },
        body: jsonSchema(endowmentWebhookSchema),
        response: {
          200: documentedResponse(successEnvelopeSchema(webhookAcceptedDataSchema), [
            responseExamples.webhookAccepted[1],
          ]),
          202: documentedResponse(successEnvelopeSchema(webhookAcceptedDataSchema), [
            responseExamples.webhookAccepted[0],
          ]),
          400: documentedResponse(errorEnvelopeSchema, errorExamples.invalidWebhookBody),
          401: documentedResponse(errorEnvelopeSchema, [
            ...errorExamples.invalidWebhookSignature,
            ...errorExamples.webhookEventIdMismatch,
          ]),
          422: documentedResponse(errorEnvelopeSchema, errorExamples.noMatchingTier),
        },
      },
    },
    async (request, reply) => {
      const ip = request.ip || 'unknown';
      if (webhookFailureLimiter.isLimited(ip)) {
        throw new AppError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan webhook tidak valid');
      }
      const rawBody = rawBodyText(request);
      const signature = request.headers['x-endowment-signature'];
      const eventIdHeader = request.headers['x-endowment-event-id'];
      const timestamp = request.headers['x-endowment-timestamp'];
      if (
        typeof signature !== 'string' ||
        typeof eventIdHeader !== 'string' ||
        typeof timestamp !== 'string' ||
        !verifyWebhookSignature({
          rawBody,
          timestamp,
          signature,
          secret: options.config.webhookSecret,
          toleranceSeconds: options.config.webhookTimestampToleranceSeconds,
        })
      ) {
        webhookFailureLimiter.hit(ip);
        notifyDashboard('webhook.failed', 'Invalid webhook signature');
        throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Signature webhook tidak valid');
      }
      webhookFailureLimiter.reset(ip);

      let parsedBody: unknown;
      try {
        parsedBody = JSON.parse(rawBody) as unknown;
      } catch {
        notifyDashboard('webhook.failed', 'Malformed webhook JSON payload');
        throw new AppError(400, 'INVALID_WEBHOOK_BODY', 'Payload webhook bukan JSON valid');
      }
      const event = parseInput(endowmentWebhookSchema, parsedBody);
      if (event.eventId !== eventIdHeader) {
        notifyDashboard('webhook.failed', 'Webhook event ID header mismatch');
        throw new AppError(401, 'WEBHOOK_EVENT_ID_MISMATCH', 'Event ID webhook tidak cocok');
      }
      let result;
      try {
        result = await store.processWebhook(event, parsedBody as Record<string, unknown>);
      } catch (err) {
        notifyDashboard(
          'webhook.failed',
          err instanceof Error ? err.message : 'Webhook processing failed',
        );
        throw err;
      }
      notifyDashboard(
        result.duplicate ? 'webhook.duplicate' : 'webhook.processed',
        event.eventType,
      );
      reply.code(result.duplicate ? 200 : 202);
      return successEnvelope(request.id, {
        accepted: true,
        duplicate: result.duplicate,
        eventId: event.eventId,
      });
    },
  );

  app.addHook('onClose', async () => {
    if (connection) await connection.close();
  });

  return app;
}
