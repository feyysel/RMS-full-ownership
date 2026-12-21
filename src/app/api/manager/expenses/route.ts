import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";
import { getCached, setCached } from "@/lib/cache";

export const runtime = "nodejs";

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

function getRange(url: URL) {
  const period = url.searchParams.get("period") || "month";
  const now = new Date();

  if (period === "year") {
    const year = Number(url.searchParams.get("year") || now.getFullYear());
    const y = Number.isFinite(year) ? year : now.getFullYear();
    const from = new Date(y, 0, 1, 0, 0, 0, 0);
    const to = new Date(y, 11, 31, 23, 59, 59, 999);
    return { period: "year" as const, from, to, label: String(y) };
  }

  if (period === "custom") {
    const fromRaw = parseDate(url.searchParams.get("from"));
    const toRaw = parseDate(url.searchParams.get("to"));
    const from = fromRaw ? startOfDay(fromRaw) : new Date(now.getFullYear(), now.getMonth(), 1);
    const to = toRaw ? endOfDay(toRaw) : endOfDay(now);
    return { period: "custom" as const, from, to, label: "Custom range" };
  }

  // month (default)
  const monthParam = url.searchParams.get("month"); // YYYY-MM
  let y = now.getFullYear();
  let m = now.getMonth();
  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
    const [yy, mm] = monthParam.split("-").map(Number);
    if (yy > 2000 && mm >= 1 && mm <= 12) {
      y = yy;
      m = mm - 1;
    }
  }
  const from = new Date(y, m, 1, 0, 0, 0, 0);
  const to = new Date(y, m + 1, 0, 23, 59, 59, 999);
  const label = from.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  return { period: "month" as const, from, to, label };
}

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId) {
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });
  }

  const url = new URL(req.url);
  const { period, from, to, label } = getRange(url);
  const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
  const limit = Math.min(10, Math.max(1, Number(url.searchParams.get("limit") || "10") || 10));
  const skip = (page - 1) * limit;
  const q = (url.searchParams.get("q") || "").trim().slice(0, 100);

  const baseWhere = {
    restaurantId: session.restaurantId,
    incurredAt: { gte: from, lte: to },
  };
  const where = {
    ...baseWhere,
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" as const } },
            { category: { contains: q, mode: "insensitive" as const } },
            { note: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const cacheKey = `expenses:${session.restaurantId}:${period}:${from.toISOString()}:${to.toISOString()}:${page}:${limit}:${q.toLowerCase()}`;
  const cached = getCached<unknown>(cacheKey);
  if (cached) return NextResponse.json(cached);

  const [expenses, totalCount, expenseAgg, revenueAgg, orderCount] = await Promise.all([
    prisma.expense.findMany({
      where,
      orderBy: [{ incurredAt: "desc" }, { createdAt: "desc" }],
      skip,
      take: limit,
      include: { createdBy: { select: { id: true, name: true } } },
    }),
    prisma.expense.count({ where }),
    prisma.expense.aggregate({
      where: baseWhere,
      _sum: { amount: true },
      _count: true,
    }),
    prisma.order.aggregate({
      where: {
        restaurantId: session.restaurantId,
        createdAt: { gte: from, lte: to },
        status: { notIn: ["CANCELLED"] },
      },
      _sum: { total: true },
      _count: true,
    }),
    prisma.order.count({
      where: {
        restaurantId: session.restaurantId,
        createdAt: { gte: from, lte: to },
        status: { notIn: ["CANCELLED"] },
      },
    }),
  ]);

  const revenue = revenueAgg._sum.total ?? 0;
  const totalExpenses = expenseAgg._sum.amount ?? 0;
  const netProfit = Math.round((revenue - totalExpenses) * 100) / 100;

  const result = {
    period,
    label,
    from: from.toISOString(),
    to: to.toISOString(),
    summary: {
      revenue: Math.round(revenue * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      netProfit,
      orderCount,
      expenseCount: expenseAgg._count,
    },
    expenses,
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      hasMore: skip + expenses.length < totalCount,
    },
  };

  setCached(cacheKey, result, 15_000);
  return NextResponse.json(result);
}

export async function POST(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId) {
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });
  }

  try {
    const body = await req.json().catch(() => null);
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const category = typeof body?.category === "string" ? body.category.trim().slice(0, 80) : null;
    const amount = typeof body?.amount === "number" ? body.amount : Number(body?.amount);
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : null;
    const incurredAt = parseDate(typeof body?.incurredAt === "string" ? body.incurredAt : null) ?? new Date();

    if (!title) return NextResponse.json({ error: "Expense title is required" }, { status: 400 });
    if (title.length > 120) return NextResponse.json({ error: "Title is too long" }, { status: 400 });
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Amount must be greater than 0" }, { status: 400 });
    }
    if (amount > 100000000) {
      return NextResponse.json({ error: "Amount is too large" }, { status: 400 });
    }

    const expense = await prisma.expense.create({
      data: {
        restaurantId: session.restaurantId,
        title,
        category: category || null,
        amount: Math.round(amount * 100) / 100,
        note: note || null,
        incurredAt,
        createdById: session.id,
      },
      include: { createdBy: { select: { id: true, name: true } } },
    });

    const { invalidateCache } = await import("@/lib/cache");
    invalidateCache(`^expenses:${session.restaurantId}:`);
    invalidateCache(`^report:${session.restaurantId}:`);

    return NextResponse.json({ expense }, { status: 201 });
  } catch (err) {
    console.error("create expense error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
