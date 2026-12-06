import { createHash, timingSafeEqual } from 'node:crypto';

import type { FastifyRequest } from 'fastify';

import { AppError } from '../../shared/errors.js';

const MAX_FAILED_ATTEMPTS = 10;
const FAILURE_WINDOW_MS = 5 * 60 * 1000;
const MAX_TRACKED_IPS = 10_000;

const failedAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function resetAdminAuthLimiter(): void {
  failedAttemptsByIp.clear();
}

function recordFailure(ip: string, now: number): void {
  const existing = failedAttemptsByIp.get(ip);
  if (!existing || existing.resetAt <= now) {
    if (failedAttemptsByIp.size >= MAX_TRACKED_IPS) {
      const oldest = failedAttemptsByIp.keys().next().value;
      if (oldest !== undefined) failedAttemptsByIp.delete(oldest);
    }
    failedAttemptsByIp.set(ip, { count: 1, resetAt: now + FAILURE_WINDOW_MS });
    return;
  }
  existing.count += 1;
}

/** Constant-time check of `X-Admin-Token` against ADMIN_DASHBOARD_TOKEN with brute-force lockout. */
export function requireAdmin(request: FastifyRequest, adminToken: string | undefined): void {
  if (!adminToken) {
    throw new AppError(503, 'DASHBOARD_DISABLED', 'ADMIN_DASHBOARD_TOKEN belum dikonfigurasi');
  }
  const ip = request.ip || 'unknown';
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (entry && entry.resetAt > now && entry.count >= MAX_FAILED_ATTEMPTS) {
    throw new AppError(
      429,
      'TOO_MANY_AUTH_ATTEMPTS',
      'Terlalu banyak percobaan autentikasi admin yang gagal',
    );
  }

  const supplied = request.headers['x-admin-token'];
  if (typeof supplied !== 'string' || !timingSafeEqual(digest(supplied), digest(adminToken))) {
    recordFailure(ip, now);
    throw new AppError(401, 'INVALID_ADMIN_TOKEN', 'Admin token tidak valid');
  }
  failedAttemptsByIp.delete(ip);
}
