import { NextResponse } from "next/server";

type Entry = { count: number; resetAt: number };

const buckets = new Map<string, Entry>();

function cleanup(now: number) {
  if (buckets.size < 5000) return;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

export function getClientIp(req: Request) {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip") || "unknown";
}

type RateLimitOptions = {
  key: string;
  limit: number;
  windowMs: number;
};

type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetAt: number;
};

async function limitWithUpstash(options: RateLimitOptions): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const windowSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
  const now = Date.now();
  const bucket = Math.floor(now / options.windowMs);
  const key = `rl:${options.key}:${bucket}`;

  const res = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["INCR", key],
      ["EXPIRE", key, windowSeconds + 5, "NX"],
    ]),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Upstash rate limit failed: ${res.status}`);
  }

  const data = (await res.json()) as Array<{ result?: unknown; error?: string }>;
  const count = Number(data?.[0]?.result);
  if (!Number.isFinite(count)) {
    throw new Error("Upstash rate limit returned invalid count");
  }

  const resetAt = (bucket + 1) * options.windowMs;
  return {
    ok: count <= options.limit,
    remaining: Math.max(0, options.limit - count),
    resetAt,
  };
}

function limitInMemory(options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  cleanup(now);
  const existing = buckets.get(options.key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + options.windowMs;
    buckets.set(options.key, { count: 1, resetAt });
    return { ok: true, remaining: Math.max(0, options.limit - 1), resetAt };
  }

  existing.count += 1;
  return {
    ok: existing.count <= options.limit,
    remaining: Math.max(0, options.limit - existing.count),
    resetAt: existing.resetAt,
  };
}

export async function rateLimit(options: RateLimitOptions) {
  let result: RateLimitResult;
  try {
    result = (await limitWithUpstash(options)) ?? limitInMemory(options);
  } catch (err) {
    // Fail open on rate-limit backend errors, but log for observability.
    console.error("rate limit backend error", err);
    result = limitInMemory(options);
  }

  if (result.ok) return null;

  const retryAfter = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  return NextResponse.json(
    { error: "Too many requests. Please try again later." },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfter) },
    }
  );
}
