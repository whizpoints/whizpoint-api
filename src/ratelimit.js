const buckets = new Map();

export function rateLimit(bucketKey, limit, windowMs = 60000) {
  const now = Date.now();
  const current = buckets.get(bucketKey);
  if (!current || current.reset < now) {
    const fresh = { count: 1, reset: now + windowMs };
    buckets.set(bucketKey, fresh);
    return { allowed: true, remaining: limit - 1, reset: fresh.reset };
  }
  current.count += 1;
  if (current.count > limit) {
    return { allowed: false, remaining: 0, reset: current.reset };
  }
  return { allowed: true, remaining: Math.max(0, limit - current.count), reset: current.reset };
}

export function clientIp(req) {
  return (
    String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

setInterval(() => {
  const now = Date.now();
  for (const [key, value] of buckets) {
    if (value.reset < now - 300000) buckets.delete(key);
  }
}, 60000).unref();
