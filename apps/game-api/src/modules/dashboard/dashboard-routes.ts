import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { AppError } from '../../shared/errors.js';
import { successEnvelope } from '../../shared/envelope.js';
import { parseInput } from '../../shared/validation.js';
import { requireAdmin } from '../admin/admin-auth.js';
import type { InstrumentedDonorDirectory } from '../endowment/donor-directory.js';
import type { AppStore } from '../../store/types.js';
import { AdminEventBus } from './admin-events.js';

// Resolves to apps/game-api/public/dashboard from both src/ (tsx) and dist/ (node).
const assetDirectory = path.resolve(
  fileURLToPath(new URL('../../../public/dashboard/', import.meta.url)),
);

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.svg', '.ttf']);

const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const statsQuerySchema = z.object({
  window: z.enum(['24h', '7d', '30d']).default('24h'),
});

interface CachedAsset {
  contentType: string;
  cacheControl: string;
  body: Buffer;
  br: Buffer | null;
  gzip: Buffer | null;
}

function precompressAsset(ext: string, body: Buffer): { br: Buffer | null; gzip: Buffer | null } {
  if (!COMPRESSIBLE_EXTS.has(ext) || body.length < 1024) {
    return { br: null, gzip: null };
  }
  const br = brotliCompressSync(body, {
    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 },
  });
  const gzip = gzipSync(body, { level: 6 });
  return {
    br: br.length < body.length ? br : null,
    gzip: gzip.length < body.length ? gzip : null,
  };
}

async function loadAssetTree(dir: string, prefix = ''): Promise<Map<string, CachedAsset>> {
  const map = new Map<string, CachedAsset>();
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const fullPath = path.resolve(dir, entry.name);
    if (!fullPath.startsWith(assetDirectory + path.sep)) continue;
    if (entry.isDirectory()) {
      const nested = await loadAssetTree(fullPath, rel);
      for (const [k, v] of nested) map.set(k, v);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      const contentType = MIME_BY_EXT[ext];
      if (!contentType) continue;
      const isHashedAsset = rel.startsWith('assets/');
      const isStaticFont = rel.startsWith('fonts/');
      const cacheControl =
        rel === 'index.html'
          ? 'no-store'
          : isHashedAsset
            ? 'public, max-age=31536000, immutable'
            : isStaticFont
              ? 'public, max-age=604800, stale-while-revalidate=86400'
              : 'public, max-age=60, must-revalidate';
      const body = await readFile(fullPath);
      const { br, gzip } = precompressAsset(ext, body);
      map.set(rel, { contentType, cacheControl, body, br, gzip });
    }
  }
  return map;
}

interface DashboardOptions {
  store: AppStore;
  donorDirectory: InstrumentedDonorDirectory;
  adminToken: string | undefined;
  eventBus?: AdminEventBus;
}

export async function registerDashboard(
  app: FastifyInstance,
  options: DashboardOptions,
): Promise<void> {
  const files = await loadAssetTree(assetDirectory);
  const bus = options.eventBus ?? new AdminEventBus();
  const startedAt = Date.now();
  const activeStreams = new Set<() => void>();

  const sendAsset = (request: FastifyRequest, reply: FastifyReply, name: string) => {
    const asset = files.get(name);
    if (!asset) throw new AppError(404, 'ROUTE_NOT_FOUND', 'Route tidak ditemukan');
    const accept =
      typeof request.headers['accept-encoding'] === 'string'
        ? request.headers['accept-encoding']
        : '';
    let payload = asset.body;
    if (asset.br && /\bbr\b/i.test(accept)) {
      payload = asset.br;
      reply.header('content-encoding', 'br');
    } else if (asset.gzip && /\bgzip\b/i.test(accept)) {
      payload = asset.gzip;
      reply.header('content-encoding', 'gzip');
    }
    return reply
      .header('content-type', asset.contentType)
      .header('content-security-policy', contentSecurityPolicy)
      .header('x-content-type-options', 'nosniff')
      .header('referrer-policy', 'no-referrer')
      .header('vary', 'accept-encoding')
      .header('cache-control', asset.cacheControl)
      .send(payload);
  };

  app.get('/dashboard', { schema: { hide: true } }, (_request, reply) =>
    reply.redirect('/dashboard/', 301),
  );
  app.get('/dashboard/', { schema: { hide: true } }, (request, reply) =>
    sendAsset(request, reply, 'index.html'),
  );
  app.get('/dashboard/*', { schema: { hide: true } }, (request, reply) => {
    const rel = (request.params as { '*'?: string })['*'] ?? '';
    return sendAsset(request, reply, rel);
  });

  app.get('/api/v1/admin/stats', { schema: { hide: true } }, async (request, reply) => {
    requireAdmin(request, options.adminToken);
    const { window } = parseInput(statsQuerySchema, request.query);

    const now = new Date();
    const queryStarted = performance.now();
    let stats = null;
    let databaseOk = true;
    try {
      stats = await options.store.getStats(now, window);
    } catch (error) {
      databaseOk = false;
      request.log.error({ err: error }, 'Dashboard stats query failed');
    }
    reply.header('cache-control', 'no-store');
    const endowmentHealth = options.donorDirectory.health();
    const isMockEndowment = /(?:^|\.)mock|localhost|127\.0\.0\.1/i.test(endowmentHealth.host);
    return successEnvelope(request.id, {
      generatedAt: now.toISOString(),
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      service: { name: 'tel-u-endowment-aquarium', apiVersion: '1.0', node: process.version },
      environment: { isMockEndowment },
      database: {
        status: databaseOk ? 'good' : 'critical',
        queryMs: Math.round(performance.now() - queryStarted),
      },
      endowment: endowmentHealth,
      stats,
    });
  });

  app.get(
    '/api/v1/admin/stream',
    { schema: { hide: true }, config: { rateLimit: false } },
    async (request, reply) => {
      requireAdmin(request, options.adminToken);
      reply.hijack();
      const raw = reply.raw;
      request.raw.setTimeout(0);
      raw.socket?.setTimeout(0);
      raw.socket?.setNoDelay(true);
      raw.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
        'x-request-id': request.id,
      });

      let closed = false;
      const writeChunk = (chunk: string) => {
        if (closed || raw.destroyed || raw.writableEnded) return;
        raw.write(chunk);
      };

      writeChunk(`event: connected\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);

      const unsubscribe = bus.subscribe((event) => {
        writeChunk(`event: update\ndata: ${JSON.stringify(event)}\n\n`);
      });

      const keepAlive = setInterval(() => {
        writeChunk(': ping\n\n');
      }, 15_000);
      keepAlive.unref();

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepAlive);
        unsubscribe();
        activeStreams.delete(cleanup);
        if (!raw.destroyed && !raw.writableEnded) {
          raw.end();
        }
      };

      activeStreams.add(cleanup);
      request.raw.on('close', cleanup);
    },
  );

  app.addHook('onClose', async () => {
    for (const cleanup of [...activeStreams]) {
      cleanup();
    }
  });
}
