/**
 * A sliding-window counter held in memory. Each server instance counts on its
 * own and forgets on restart, so this slows abuse rather than preventing it.
 */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();

  return function allow(key: string, now: number = Date.now()): boolean {
    if (hits.size > 5000) {
      for (const [k, times] of hits) {
        if (times[times.length - 1] <= now - windowMs) hits.delete(k);
      }
    }
    const recent = (hits.get(key) || []).filter((t) => t > now - windowMs);
    const allowed = recent.length < limit;
    if (allowed) recent.push(now);
    hits.set(key, recent);
    return allowed;
  };
}
