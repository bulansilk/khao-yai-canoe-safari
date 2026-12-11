// Tiny in-memory fixed-window limiter. Single API instance on Railway, so per-process
// memory is enough — no new dependency. Counters reset on restart, which is acceptable
// for brute-force slowing (not a billing-grade quota).
const buckets = new Map();

// Records one hit for `key`; returns true when the key is now over `max` within `windowMs`.
function hitExceeds(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now >= b.resetAt) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  return b.count > max;
}

// Read-only check (does not count a hit).
function isBlocked(key, max) {
  const b = buckets.get(key);
  return !!b && Date.now() < b.resetAt && b.count >= max;
}

// Forget a key (e.g. after a successful login, so earlier typos stop counting).
function clear(key) {
  buckets.delete(key);
}

// Seconds until the key's window ends (0 if it has no active window) — for Retry-After.
function secondsLeft(key) {
  const b = buckets.get(key);
  return b ? Math.max(0, Math.ceil((b.resetAt - Date.now()) / 1000)) : 0;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now >= b.resetAt) buckets.delete(k);
}, 10 * 60 * 1000).unref();

module.exports = { hitExceeds, isBlocked, clear, secondsLeft };
