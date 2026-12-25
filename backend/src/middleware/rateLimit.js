/**
 * Lightweight in-memory fixed-window rate limiter for auth endpoints.
 * Limitation: Single-instance only (resets on restart and is not shared
 * across multiple backend replicas). Suitable for single-node deployments.
 */
export function createRateLimiter({
  name,
  windowMs,
  max,
  message = "Too many attempts. Please wait and try again.",
  skip = () => false,
}) {
  const buckets = new Map();

  // Periodically prune expired entries without keeping the event loop alive.
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, windowMs);
  timer.unref();

  return function rateLimit(req, res, next) {
    if (skip(req)) {
      return next();
    }

    const now = Date.now();
    const client = req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${name}:${client}`;

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;

    if (entry.count > max) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.resetAt - now) / 1000)
      );

      res.set("Retry-After", String(retryAfterSeconds));

      return res.status(429).json({
        error: {
          code: "TOO_MANY_REQUESTS",
          message,
        },
      });
    }

    return next();
  };
}