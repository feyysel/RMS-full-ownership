"use client";

import * as React from "react";

const inflight = new Map<string, Promise<unknown>>();

export function useFetch<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = React.useState<T | null>(null);
  const [loading, setLoading] = React.useState(Boolean(url));
  const [error, setError] = React.useState<string | null>(null);

  const refresh = React.useCallback(async (showLoading = false) => {
    if (!url) {
      setLoading(false);
      return;
    }
    if (showLoading) setLoading(true);
    try {
      let p = inflight.get(url);
      if (!p) {
        p = fetch(url).then((res) => {
          if (!res.ok) return res.json().then((d) => { throw new Error(d?.error ?? "Failed"); });
          return res.json();
        });
        inflight.set(url, p);
      }
      const result = await p;
      setData(result as T);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
      if (url) inflight.delete(url);
    }
  }, [url]);

  React.useEffect(() => {
    const id = setTimeout(() => {
      void refresh();
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, loading, error, refresh };
}
