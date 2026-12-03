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

export interface AdminClient {
  request: <T>(method: string, path: string, body?: unknown) => Promise<T>;
  downloadCsv: (
    kind: 'fish.csv' | 'donors.csv' | 'donations.csv' | 'webhooks.csv',
  ) => Promise<void>;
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

  async function downloadCsv(
    kind: 'fish.csv' | 'donors.csv' | 'donations.csv' | 'webhooks.csv',
  ): Promise<void> {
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

  return { request, downloadCsv };
}
