import type { StreamStatus } from './types';

export class ApiError extends Error {
  public constructor(
    message: string,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

export type CsvExportKind =
  'fish.csv' | 'donors.csv' | 'donations.csv' | 'webhooks.csv' | 'audit.csv';

export interface AdminClient {
  request: <T>(method: string, path: string, body?: unknown) => Promise<T>;
  downloadCsv: (kind: CsvExportKind) => Promise<void>;
  subscribeStream: (
    onEvent: (eventName: string, payload: unknown) => void,
    onStatus?: (status: StreamStatus) => void,
  ) => () => void;
}

export function createAdminClient(
  getToken: () => string | null,
  getActor: () => string,
  onUnauthorized: (message?: string) => void,
): AdminClient {
  function headers(extra: Record<string, string> = {}): Record<string, string> {
    const token = getToken();
    const actor = getActor().trim();
    return {
      ...(token ? { 'x-admin-token': token } : {}),
      ...(actor ? { 'x-admin-actor': actor } : {}),
      ...extra,
    };
  }

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = getToken();
    if (!token) {
      onUnauthorized();
      throw new ApiError('Not signed in', 'UNAUTHORIZED');
    }
    const response = await fetch(`/api/v1/admin${path}`, {
      method,
      headers: headers({
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      }),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const payload = (await response.json().catch(() => null)) as {
      data?: T;
      error?: { code?: string; message?: string; details?: Array<{ message?: string }> };
    } | null;

    if (response.status === 401) {
      onUnauthorized('That admin token was rejected.');
      throw new ApiError('Unauthorized', 'UNAUTHORIZED');
    }
    if (!response.ok || !payload || payload.data === undefined) {
      const err = payload?.error;
      let message = err?.message ?? `Request failed (${response.status})`;
      const firstDetail = Array.isArray(err?.details) ? err.details[0]?.message : undefined;
      if (firstDetail) message = `${message}: ${firstDetail}`;
      throw new ApiError(message, err?.code, err?.details);
    }
    return payload.data;
  }

  async function downloadCsv(kind: CsvExportKind): Promise<void> {
    const response = await fetch(`/api/v1/admin/export/${kind}`, {
      headers: headers(),
      cache: 'no-store',
    });
    if (response.status === 401) {
      onUnauthorized();
      throw new ApiError('Unauthorized', 'UNAUTHORIZED');
    }
    if (!response.ok) {
      throw new ApiError(`Export failed (${response.status})`);
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = match?.[1] ?? kind;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function subscribeStream(
    onEvent: (eventName: string, payload: unknown) => void,
    onStatus?: (status: StreamStatus) => void,
  ): () => void {
    let closed = false;
    let activeAbort: AbortController | null = null;
    let retryTimer: number | null = null;
    let backoffMs = 2000;

    async function connect() {
      if (closed) return;
      const token = getToken();
      if (!token) {
        onStatus?.('off');
        return;
      }
      onStatus?.('connecting');
      const controller = new AbortController();
      activeAbort = controller;

      try {
        const response = await fetch('/api/v1/admin/stream', {
          headers: headers({ accept: 'text/event-stream' }),
          cache: 'no-store',
          signal: controller.signal,
        });
        if (response.status === 401) {
          onStatus?.('off');
          onUnauthorized('That admin token was rejected.');
          return;
        }
        if (!response.ok || !response.body) {
          throw new Error(`Stream unavailable (${response.status})`);
        }

        backoffMs = 2000;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!closed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(':')) continue;
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of frame.split(/\r?\n/)) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            }
            const rawData = dataLines.join('\n');
            let parsed: unknown = rawData;
            if (rawData) {
              try {
                parsed = JSON.parse(rawData) as unknown;
              } catch {
                parsed = rawData;
              }
            }
            if (eventName === 'connected') onStatus?.('live');
            else onEvent(eventName, parsed);
          }
        }
      } catch (err) {
        if (closed || (err instanceof DOMException && err.name === 'AbortError')) return;
      } finally {
        if (activeAbort === controller) activeAbort = null;
      }

      if (!closed) {
        onStatus?.('connecting');
        const delay = backoffMs;
        backoffMs = Math.min(backoffMs * 2, 15_000);
        retryTimer = window.setTimeout(() => {
          void connect();
        }, delay);
      }
    }

    void connect();

    return () => {
      closed = true;
      onStatus?.('off');
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      activeAbort?.abort();
    };
  }

  return { request, downloadCsv, subscribeStream };
}
