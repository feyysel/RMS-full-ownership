"use client";

import * as React from "react";

type CacheEntry = { data: unknown; ts: number };
const inflight = new Map<string, Promise<unknown>>();
const cache = new Map<string, CacheEntry>();
const DEFAULT_TTL = 30_000;

export function invalidateFetchCache(prefix?: string) {
  if (!prefix) { cache.clear(); return; }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

export function useFetch<T>(url: string | null, deps: unknown[] = [], opts?: { ttl?: number }) {
  const ttl = opts?.ttl ?? DEFAULT_TTL;
  const cached = url ? cache.get(url) : null;
  const fresh = cached ? (Date.now() - cached.ts < ttl) : false;
  const [data, setData] = React.useState<T | null>((cached?.data as T) ?? null);
  const [loading, setLoading] = React.useState(Boolean(url) && !cached);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = React.useCallback(async (showLoading = false) => {
    if (!url) {
      setLoading(false);
      return;
    }
    const existing = cache.get(url);
    if (showLoading && !existing) setLoading(true);
    try {
      let p = inflight.get(url);
      if (!p) {
        p = fetch(url, { cache: "no-store" }).then(async (res) => {
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error((json as { error?: string })?.error ?? "Failed");
          return json;
        });
        inflight.set(url, p);
      }
      const result = await p;
      cache.set(url, { data: result, ts: Date.now() });
      setData(result as T);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      inflight.delete(url);
      setLoading(false);
    }
  }, [url]);

  React.useEffect(() => {
    if (!url) { setLoading(false); return; }
    const existing = cache.get(url);
    if (existing) {
      setData(existing.data as T);
      setLoading(false);
      // stale-while-revalidate
      if (Date.now() - existing.ts >= ttl) void refresh(false);
      return;
    }
    void refresh(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);

  return { data, loading, error, refresh };
}
