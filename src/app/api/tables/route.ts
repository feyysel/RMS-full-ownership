import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";
import { getCached, setCached, invalidateCache } from "@/lib/cache";

const TABLES_TTL = 4000;

export const runtime = "nodejs";

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER", "WAITER", "CASHIER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId)
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  const assignedTo = new URL(req.url).searchParams.get("assignedTo");
  const waiterFilter =
    session.role === "WAITER"
      ? assignedTo === null
        ? { waiterId: session.id }
        : { waiterId: assignedTo === session.id ? session.id : "__none__" }
      : {};

  const url = new URL(req.url);
  const pageRaw = url.searchParams.get("page");
  const limitRaw = url.searchParams.get("limit");
  const page = pageRaw ? Math.max(1, Number(pageRaw) || 1) : null;
  const limit = limitRaw ? Math.min(100, Math.max(1, Number(limitRaw) || 20)) : null;
  const skip = page && limit ? (page - 1) * limit : undefined;

  const scopeKey = session.role === "WAITER" ? `w:${session.id}` : "all";
  const cacheKey = `tables:${session.restaurantId}:${scopeKey}:${page ?? "all"}:${limit ?? "all"}`;
  const cached = getCached<unknown>(cacheKey);
  if (cached) return NextResponse.json(cached);

  const where = { restaurantId: session.restaurantId, ...waiterFilter };
  const [tables, total] = await Promise.all([
    prisma.table.findMany({
      where,
      select: {
        id: true,
        number: true,
        code: true,
        status: true,
        waiter: { select: { id: true, name: true } },
        bellCalls: {
          where: { status: "RINGING" },
          orderBy: { createdAt: "desc" },
          select: { id: true, createdAt: true },
        },
        orders: {
          where: {
            status: { in: ["PENDING", "ACCEPTED", "COOKING", "READY", "SERVED"] },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            total: true,
            waiter: { select: { id: true, name: true } },
            items: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { number: "asc" },
      ...(skip !== undefined ? { skip } : {}),
      ...(limit ? { take: limit } : {}),
    }),
    prisma.table.count({ where }),
  ]);

  const result = { tables, pagination: { page: page ?? 1, limit: limit ?? total, total, totalPages: limit ? Math.max(1, Math.ceil(total / limit)) : 1, hasMore: limit && page ? skip! + tables.length < total : false } };
  setCached(cacheKey, result, TABLES_TTL);
  return NextResponse.json(result);
}

export async function POST(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId)
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  try {
    const body = await req.json().catch(() => null);
    const number = typeof body?.number === "number" && Number.isInteger(body.number) ? body.number : NaN;
    const waiterId = typeof body?.waiterId === "string" ? body.waiterId : null;
    if (!Number.isFinite(number) || number <= 0 || number >= 100000)
      return NextResponse.json({ error: "A valid table number is required" }, { status: 400 });

    const existing = await prisma.table.findUnique({
      where: { restaurantId_number: { restaurantId: session.restaurantId, number } },
    });
    if (existing)
      return NextResponse.json({ error: "Table number already exists" }, { status: 409 });

    let validatedWaiterId: string | null = null;
    if (waiterId) {
      const waiter = await prisma.user.findFirst({
        where: { id: waiterId, restaurantId: session.restaurantId, role: "WAITER", isActive: true },
        select: { id: true },
      });
      if (!waiter) return NextResponse.json({ error: "Waiter not found" }, { status: 400 });
      validatedWaiterId = waiter.id;
    }

    const { randomUUID } = await import("node:crypto");
    const table = await prisma.table.create({
      data: {
        number,
        waiterId: validatedWaiterId,
        restaurantId: session.restaurantId,
        code: `T${session.restaurantId.slice(0, 6)}-${number}-${randomUUID().slice(0, 4)}`,
      },
    });

    invalidateCache(`^tables:${session.restaurantId}`);
    return NextResponse.json({ table });
  } catch (err) {
    console.error("create table error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
