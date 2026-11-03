// A tiny in-memory cache for expensive, read-mostly summaries (dashboard totals, fee figures, analytics).
// Entries last a short time AND are thrown away the moment anyone saves a change through the API, so people
// see their own change straight away. (With several server instances each keeps its own; another instance's
// cache can be at most `ttlMs` behind, which is fine for summaries.)
const caches = new Set();

export function createCache({ ttlMs = 30_000, max = 200 } = {}) {
  const store = new Map();
  const cache = {
    // The pending answer is what's stored, so a crowd asking at the moment an entry expires triggers ONE
    // calculation, not one each.
    get(key, load) {
      const hit = store.get(key);
      if (hit && hit.until > Date.now()) return hit.promise;
      const promise = Promise.resolve().then(load);
      store.set(key, { until: Date.now() + ttlMs, promise });
      promise.catch(() => { if (store.get(key)?.promise === promise) store.delete(key); }); // never keep a failure
      if (store.size > max) store.delete(store.keys().next().value);
      return promise;
    },
    clear: () => store.clear(),
  };
  caches.add(cache);
  return cache;
}

export const clearAllCaches = () => caches.forEach((c) => c.clear());

/** Express middleware: after any successful change (POST/PUT/PATCH/DELETE), drop every cached summary. */
export function invalidateCachesOnWrite(req, res, next) {
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    res.on("finish", () => { if (res.statusCode < 400) clearAllCaches(); });
  }
  next();
}
