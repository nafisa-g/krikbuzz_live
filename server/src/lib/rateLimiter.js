// Sliding-window rate limiter kept in memory.
// Example: new RateLimiter({ limit: 5, windowMs: 10_000 }) allows 5 hits per
// key in any 10-second window.
//
// Trade-off: the counts live in this process only. With two server instances
// each would count separately; the fix is to keep the counts in Redis.

class RateLimiter {
  constructor({ limit, windowMs }) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.hits = new Map(); // key -> array of timestamps, oldest first
  }

  // Records a hit if allowed. Returns { ok, retryAfterMs }.
  tryConsume(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) || []).filter((time) => time > cutoff);

    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return { ok: false, retryAfterMs: recent[0] + this.windowMs - now };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return { ok: true, retryAfterMs: 0 };
  }

  // Drops keys with no recent hits so the map cannot grow forever.
  sweep(now = Date.now()) {
    const cutoff = now - this.windowMs;
    for (const [key, times] of this.hits) {
      if (times[times.length - 1] <= cutoff) this.hits.delete(key);
    }
  }
}

module.exports = { RateLimiter };
