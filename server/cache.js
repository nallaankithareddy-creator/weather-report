/**
 * Small TTL cache used to stay inside the OpenWeatherMap free-tier quota.
 */
export function createCache({ ttlMs = 10 * 60 * 1000, max = 500 } = {}) {
  const store = new Map();

  return {
    get(key) {
      const hit = store.get(key);
      if (!hit) return undefined;
      if (hit.expires <= Date.now()) {
        store.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value, ttl = ttlMs) {
      if (!store.has(key) && store.size >= max) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
      }
      store.set(key, { value, expires: Date.now() + ttl });
    },
    clear() {
      store.clear();
    },
    get size() {
      return store.size;
    },
  };
}
