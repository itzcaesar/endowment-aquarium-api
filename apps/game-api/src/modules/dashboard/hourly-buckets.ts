export type StatsWindow = '24h' | '7d' | '30d';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function buildHourly(now: Date, addCount: (first: number, counts: number[]) => void) {
  const currentHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  const first = currentHour - 23 * HOUR_MS;
  const counts = new Array<number>(24).fill(0);
  addCount(first, counts);
  return counts.map((count, index) => ({
    hour: new Date(first + index * HOUR_MS).toISOString(),
    count,
  }));
}

function buildDaily(now: Date, days: number, addCount: (first: number, counts: number[]) => void) {
  const currentDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const first = currentDay - (days - 1) * DAY_MS;
  const counts = new Array<number>(days).fill(0);
  addCount(first, counts);
  return counts.map((count, index) => ({
    hour: new Date(first + index * DAY_MS).toISOString(),
    count,
  }));
}

/** Builds 24 hourly buckets ending with the hour that contains `now`, oldest first. */
export function hourlyBuckets(
  now: Date,
  timestamps: Iterable<Date>,
): Array<{ hour: string; count: number }> {
  return buildHourly(now, (first, counts) => {
    for (const timestamp of timestamps) {
      const index = Math.floor((timestamp.getTime() - first) / HOUR_MS);
      if (index >= 0 && index < 24) counts[index] = (counts[index] ?? 0) + 1;
    }
  });
}

/** Builds 24 hourly buckets from pre-aggregated SQL `date_trunc('hour', created_at)` rows. */
export function hourlyBucketsFromAggregates(
  now: Date,
  rows: Iterable<{ bucket: Date | string; count: number }>,
): Array<{ hour: string; count: number }> {
  return buildHourly(now, (first, counts) => {
    for (const row of rows) {
      const ms = new Date(row.bucket).getTime();
      const index = Math.floor((ms - first) / HOUR_MS);
      if (index >= 0 && index < 24) counts[index] = (counts[index] ?? 0) + row.count;
    }
  });
}

/** Builds activity buckets for `24h` (hourly), `7d` (7 daily), or `30d` (30 daily). */
export function eventBuckets(
  now: Date,
  window: StatsWindow,
  timestamps: Iterable<Date>,
): Array<{ hour: string; count: number }> {
  if (window === '24h') return hourlyBuckets(now, timestamps);
  const days = window === '7d' ? 7 : 30;
  return buildDaily(now, days, (first, counts) => {
    for (const timestamp of timestamps) {
      const utcDay = Date.UTC(
        timestamp.getUTCFullYear(),
        timestamp.getUTCMonth(),
        timestamp.getUTCDate(),
      );
      const index = Math.round((utcDay - first) / DAY_MS);
      if (index >= 0 && index < days) counts[index] = (counts[index] ?? 0) + 1;
    }
  });
}

/** Builds activity buckets from SQL `date_trunc('hour' | 'day', ...)` rows. */
export function eventBucketsFromAggregates(
  now: Date,
  window: StatsWindow,
  rows: Iterable<{ bucket: Date | string; count: number }>,
): Array<{ hour: string; count: number }> {
  if (window === '24h') return hourlyBucketsFromAggregates(now, rows);
  const days = window === '7d' ? 7 : 30;
  return buildDaily(now, days, (first, counts) => {
    for (const row of rows) {
      const date = new Date(row.bucket);
      const utcDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
      const index = Math.round((utcDay - first) / DAY_MS);
      if (index >= 0 && index < days) counts[index] = (counts[index] ?? 0) + row.count;
    }
  });
}
