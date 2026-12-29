const WINDOW_MS = 60_000;
const MAX_KEYS = 10_000;
const hits = new Map<string, number[]>();

/**
 * Sliding-window limiter held in memory, so each server instance counts separately.
 * Returns the seconds to wait, or 0 when the request is allowed.
 */
export function rateLimit(key: string, limit: number, now = Date.now()): number {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) return Math.ceil((recent[0] + WINDOW_MS - now) / 1000);
  recent.push(now);
  hits.delete(key);
  hits.set(key, recent);
  if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value!);
  return 0;
}
