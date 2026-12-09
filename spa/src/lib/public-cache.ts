type Entry = {
  expiresAt: number;
  staleUntil: number;
  value: Promise<unknown>;
  pending?: boolean;
  refresh?: Promise<unknown>;
};

const entries = new Map<string, Entry>();

/**
 * Short-lived in-memory cache for public catalogue/configuration responses.
 * Fresh data is returned immediately; recently expired data is served while a
 * background refresh runs. Never use this for account or editor draft data.
 */
export function publicCache<T>(key: string, load: () => Promise<T>, ttlMs = 30_000, staleMs = 5 * 60_000): Promise<T> {
  const now = Date.now();
  const cached = entries.get(key);

  if (cached?.pending || cached && cached.expiresAt > now) return cached.value as Promise<T>;

  if (cached && cached.staleUntil > now) {
    if (!cached.refresh) {
      const refresh = load()
        .then((value) => {
          if (entries.get(key) === cached) {
            cached.value = Promise.resolve(value);
            cached.expiresAt = Date.now() + ttlMs;
            cached.staleUntil = cached.expiresAt + staleMs;
          }
          return value;
        })
        .catch((error) => {
          cached.staleUntil = Math.min(cached.staleUntil, Date.now() + 30_000);
          throw error;
        })
        .finally(() => { cached.refresh = undefined; });
      cached.refresh = refresh;
      void refresh.catch(() => {});
    }
    return cached.value as Promise<T>;
  }

  let value: Promise<T>;
  const entry: Entry = { expiresAt: now, staleUntil: now, value: Promise.resolve(undefined), pending: true };
  value = load().then((result) => {
    if (entries.get(key) === entry) {
      entry.pending = false;
      entry.expiresAt = Date.now() + ttlMs;
      entry.staleUntil = entry.expiresAt + staleMs;
    }
    return result;
  }).catch((error) => {
    if (entries.get(key) === entry) entries.delete(key);
    throw error;
  });
  entry.value = value;

  if (entries.size >= 80) {
    for (const [entryKey, item] of entries) {
      if (item.staleUntil <= now) entries.delete(entryKey);
      if (entries.size < 60) break;
    }
    if (entries.size >= 80) entries.delete(entries.keys().next().value as string);
  }
  entries.set(key, entry);
  return value;
}
