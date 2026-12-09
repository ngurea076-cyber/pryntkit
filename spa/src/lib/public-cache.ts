type Entry = { expiresAt: number; value: Promise<unknown> };
const entries = new Map<string, Entry>();

/** Short-lived cache for public catalogue/configuration responses; never use for account data. */
export function publicCache<T>(key: string, load: () => Promise<T>, ttlMs = 20_000): Promise<T> {
  const now = Date.now();
  const cached = entries.get(key);
  if (cached && cached.expiresAt > now) return cached.value as Promise<T>;

  let value: Promise<T>;
  value = load().catch((error) => {
    if (entries.get(key)?.value === value) entries.delete(key);
    throw error;
  });
  if (entries.size >= 80) {
    for (const [entryKey, entry] of entries) {
      if (entry.expiresAt <= now) entries.delete(entryKey);
      if (entries.size < 60) break;
    }
    if (entries.size >= 80) entries.delete(entries.keys().next().value as string);
  }
  entries.set(key, { expiresAt: now + ttlMs, value });
  return value;
}
