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
function startOfDay(d: Date) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function endOfDay(d: Date) { const x = new Date(d); x.setHours(23,59,59,999); return x; }

function getRange(url: URL) {
  const period = url.searchParams.get("period") || "month";
  const now = new Date();
  if (period === "year") {
    const year = Number(url.searchParams.get("year") || now.getFullYear());
    const y = Number.isFinite(year) ? year : now.getFullYear();
    return { period: "year" as const, from: new Date(y,0,1,0,0,0,0), to: new Date(y,11,31,23,59,59,999), label: String(y) };
  }
  if (period === "custom") {
    const fromRaw = parseDate(url.searchParams.get("from"));
    const toRaw = parseDate(url.searchParams.get("to"));
    return { period: "custom" as const, from: fromRaw ? startOfDay(fromRaw) : new Date(now.getFullYear(), now.getMonth(), 1), to: toRaw ? endOfDay(toRaw) : endOfDay(now), label: "Custom range" };
  }
  const monthParam = url.searchParams.get("month");
  let y = now.getFullYear(); let m = now.getMonth();
  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
    const [yy, mm] = monthParam.split("-").map(Number);
    if (yy > 2000 && mm >= 1 && mm <= 12) { y = yy; m = mm - 1; }
  }
  const from = new Date(y, m, 1, 0, 0, 0, 0);
  const to = new Date(y, m + 1, 0, 23, 59, 59, 999);
  return { period: "month" as const, from, to, label: from.toLocaleDateString("en-US", { month: "long", year: "numeric" }) };
}

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId) return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  const { period, from, to, label } = getRange(new URL(req.url));
  const cacheKey = `report:${session.restaurantId}:${period}:${from.toISOString()}:${to.toISOString()}`;
  const cached = getCached<unknown>(cacheKey);
  if (cached) return NextResponse.json(cached);
  const rid = session.restaurantId;
  const orderWhere = { restaurantId: rid, createdAt: { gte: from, lte: to } };

  const [orders, expenses, expenseAgg, revenueAgg, refundedAgg, voidedCount, topItems, payments] = await Promise.all([
    prisma.order.findMany({
      where: orderWhere,
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { id:true, orderNumber:true, status:true, type:true, total:true, discount:true, paymentMethod:true, createdAt:true, tableLabel:true, refunded:true, voided:true, waiter:{select:{name:true}}, cashier:{select:{name:true}} },
    }),
    prisma.expense.findMany({
      where: { restaurantId: rid, incurredAt: { gte: from, lte: to } },
      orderBy: [{ incurredAt: "desc" }, { createdAt: "desc" }],
      take: 500,
      include: { createdBy: { select: { name: true } } },
    }),
    prisma.expense.aggregate({ where: { restaurantId: rid, incurredAt: { gte: from, lte: to } }, _sum: { amount: true }, _count: true }),
    prisma.order.aggregate({ where: { ...orderWhere, status: { notIn: ["CANCELLED"] } }, _sum: { total: true, discount: true }, _count: true }),
    prisma.order.aggregate({ where: { ...orderWhere, refunded: true }, _sum: { total: true }, _count: true }),
    prisma.order.count({ where: { ...orderWhere, voided: true } }),
    prisma.orderItem.groupBy({
      by: ["name"],
      where: { order: { ...orderWhere, status: { notIn: ["CANCELLED"] } } },
      _sum: { quantity: true, price: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: 20,
    }),
    prisma.order.groupBy({
      by: ["paymentMethod"],
      where: { ...orderWhere, status: { notIn: ["CANCELLED"] }, paymentMethod: { not: null } },
      _count: true,
      _sum: { total: true },
    }),
  ]);

  const revenue = revenueAgg._sum.total ?? 0;
  const totalExpenses = expenseAgg._sum.amount ?? 0;
  const netProfit = Math.round((revenue - totalExpenses) * 100) / 100;

  const salesByDayMap = new Map<string, { date: string; revenue: number; orders: number }>();
  for (const o of orders) {
    if (o.status === "CANCELLED") continue;
    const key = new Date(o.createdAt).toISOString().slice(0, 10);
    const row = salesByDayMap.get(key) ?? { date: key, revenue: 0, orders: 0 };
    row.revenue += o.total;
    row.orders += 1;
    salesByDayMap.set(key, row);
  }
  const salesByDay = Array.from(salesByDayMap.values()).sort((a,b)=>a.date.localeCompare(b.date)).map(r=>({ ...r, revenue: Math.round(r.revenue*100)/100 }));

  const expensesByCategoryMap = new Map<string, number>();
  for (const e of expenses) {
    const key = e.category?.trim() || "Uncategorized";
    expensesByCategoryMap.set(key, (expensesByCategoryMap.get(key) ?? 0) + e.amount);
  }
  const expensesByCategory = Array.from(expensesByCategoryMap.entries()).map(([category, amount]) => ({ category, amount: Math.round(amount*100)/100 })).sort((a,b)=>b.amount-a.amount);

  const result = {
    period,
    label,
    from: from.toISOString(),
    to: to.toISOString(),
    summary: {
      revenue: Math.round(revenue * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      netProfit,
      orders: revenueAgg._count,
      discounts: Math.round((revenueAgg._sum.discount ?? 0) * 100) / 100,
      refundedAmount: Math.round((refundedAgg._sum.total ?? 0) * 100) / 100,
      refundedCount: refundedAgg._count,
      voidedCount,
      expenseCount: expenseAgg._count,
    },
    salesByDay,
    paymentMethods: payments.map(p => ({ method: p.paymentMethod ?? "UNKNOWN", count: p._count, total: Math.round((p._sum.total ?? 0) * 100) / 100 })),
    topItems: topItems.map(t => ({ name: t.name, quantity: t._sum.quantity ?? 0, sales: Math.round((t._sum.price ?? 0) * 100) / 100 })),
    expensesByCategory,
    expenses: expenses.map(e => ({ id:e.id, title:e.title, category:e.category, amount:e.amount, note:e.note, incurredAt:e.incurredAt, createdBy:e.createdBy?.name ?? null })),
    orders: orders.map(o => ({ id:o.id, orderNumber:o.orderNumber, status:o.status, type:o.type, total:o.total, discount:o.discount, paymentMethod:o.paymentMethod, createdAt:o.createdAt, tableLabel:o.tableLabel, refunded:o.refunded, voided:o.voided, waiter:o.waiter?.name ?? null, cashier:o.cashier?.name ?? null })),
  };

  setCached(cacheKey, result, 30_000);
  return NextResponse.json(result);
}
