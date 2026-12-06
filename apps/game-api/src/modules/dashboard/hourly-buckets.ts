const HOUR_MS = 60 * 60 * 1000;

/** Builds 24 hourly buckets ending with the hour that contains `now`, oldest first. */
export function hourlyBuckets(
  now: Date,
  timestamps: Iterable<Date>,
): Array<{ hour: string; count: number }> {
  const currentHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  const first = currentHour - 23 * HOUR_MS;
  const counts = new Array<number>(24).fill(0);
  for (const timestamp of timestamps) {
    const index = Math.floor((timestamp.getTime() - first) / HOUR_MS);
    if (index >= 0 && index < 24) counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts.map((count, index) => ({
    hour: new Date(first + index * HOUR_MS).toISOString(),
    count,
  }));
}

/** Builds 24 hourly buckets from pre-aggregated SQL `date_trunc('hour', created_at)` rows. */
export function hourlyBucketsFromAggregates(
  now: Date,
  rows: Iterable<{ bucket: Date | string; count: number }>,
): Array<{ hour: string; count: number }> {
  const currentHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  const first = currentHour - 23 * HOUR_MS;
  const counts = new Array<number>(24).fill(0);
  for (const row of rows) {
    const ms = new Date(row.bucket).getTime();
    const index = Math.floor((ms - first) / HOUR_MS);
    if (index >= 0 && index < 24) counts[index] = (counts[index] ?? 0) + row.count;
  }
  return counts.map((count, index) => ({
    hour: new Date(first + index * HOUR_MS).toISOString(),
    count,
  }));
}
