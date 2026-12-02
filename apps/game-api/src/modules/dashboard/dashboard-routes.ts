import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { FastifyInstance, FastifyReply } from 'fastify';

import { AppError } from '../../shared/errors.js';
import { successEnvelope } from '../../shared/envelope.js';
import { requireAdmin } from '../admin/admin-auth.js';
import type { InstrumentedDonorDirectory } from '../endowment/donor-directory.js';
import type { AppStore } from '../../store/types.js';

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
};

const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

interface CachedAsset {
  contentType: string;
  cacheControl: string;
  body: Buffer;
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
      const cacheControl =
        rel === 'index.html'
          ? 'no-store'
          : isHashedAsset
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=60, must-revalidate';
      map.set(rel, { contentType, cacheControl, body: await readFile(fullPath) });
    }
  }
  return map;
}

interface DashboardOptions {
  store: AppStore;
  donorDirectory: InstrumentedDonorDirectory;
  adminToken: string | undefined;
}

export async function registerDashboard(
  app: FastifyInstance,
  options: DashboardOptions,
): Promise<void> {
  const files = await loadAssetTree(assetDirectory);
  const startedAt = Date.now();

  const sendAsset = (reply: FastifyReply, name: string) => {
    const asset = files.get(name);
    if (!asset) throw new AppError(404, 'ROUTE_NOT_FOUND', 'Route tidak ditemukan');
    return reply
      .header('content-type', asset.contentType)
      .header('content-security-policy', contentSecurityPolicy)
      .header('x-content-type-options', 'nosniff')
      .header('referrer-policy', 'no-referrer')
      .header('cache-control', asset.cacheControl)
      .send(asset.body);
  };

  app.get('/dashboard', { schema: { hide: true } }, (_request, reply) =>
    reply.redirect('/dashboard/', 301),
  );
  app.get('/dashboard/', { schema: { hide: true } }, (_request, reply) =>
    sendAsset(reply, 'index.html'),
  );
  app.get('/dashboard/*', { schema: { hide: true } }, (request, reply) => {
    const rel = (request.params as { '*'?: string })['*'] ?? '';
    return sendAsset(reply, rel);
  });

  app.get('/api/v1/admin/stats', { schema: { hide: true } }, async (request, reply) => {
    requireAdmin(request, options.adminToken);

    const now = new Date();
    const queryStarted = performance.now();
    let stats = null;
    let databaseOk = true;
    try {
      stats = await options.store.getStats(now);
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
}
