import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";
import { getCached, setCached } from "@/lib/cache";

const NOTIF_TTL = 15000;

export const runtime = "nodejs";

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER", "KITCHEN", "WAITER", "CASHIER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || "20") || 20));
  const skip = (page - 1) * limit;

  const where = {
    restaurantId: session.restaurantId ?? undefined,
    OR: session.restaurantId
      ? [
          { userId: session.id },
          { userId: null, role: session.role },
          { role: null, userId: null },
        ]
      : [{ userId: session.id }],
  };

  const cacheKey = `notifs:${session.id}:${session.restaurantId ?? "none"}:${page}:${limit}`;
  const cached = getCached<unknown>(cacheKey);
  if (cached) return NextResponse.json(cached);

  const [notifications, total, unread] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      select: { id: true, title: true, body: true, type: true, read: true, createdAt: true },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { ...where, read: false } }),
  ]);

  const result = {
    notifications,
    unread,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), hasMore: skip + notifications.length < total },
  };
  setCached(cacheKey, result, NOTIF_TTL);
  return NextResponse.json(result);
}

export async function POST(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER", "KITCHEN", "WAITER", "CASHIER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;

  const { ids } = await req.json().catch(() => ({ ids: null }));

  const scope: Record<string, unknown> = session.restaurantId
    ? {
        OR: [
          { userId: session.id },
          { userId: null, role: session.role },
        ],
      }
    : { userId: session.id };

  if (Array.isArray(ids) && ids.length > 0) {
    await prisma.notification.updateMany({
      where: { id: { in: ids }, ...scope },
      data: { read: true },
    });
  } else {
    await prisma.notification.updateMany({
      where: scope,
      data: { read: true },
    });
  }

  const { invalidateCache } = await import("@/lib/cache");
  invalidateCache(`^notifs:${session.id}:${session.restaurantId ?? "none"}`);

  return NextResponse.json({ ok: true });
}
