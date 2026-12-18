import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId) return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
  const limit = Math.min(10, Math.max(1, Number(url.searchParams.get("limit") || "10") || 10));
  const status = url.searchParams.get("status") || "";
  const q = (url.searchParams.get("q") || "").trim();
  const skip = (page - 1) * limit;

  const where: any = { restaurantId: session.restaurantId };
  if (status) where.status = status;
  if (q) {
    const num = Number(q.replace(/[^0-9]/g, ""));
    where.OR = [
      ...(Number.isFinite(num) && num > 0 ? [{ orderNumber: num }] : []),
      { tableLabel: { contains: q, mode: "insensitive" } },
      { waiter: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        items: { select: { id: true, name: true, quantity: true, price: true, status: true } },
        table: { select: { number: true, code: true } },
        waiter: { select: { id: true, name: true } },
        cashier: { select: { id: true, name: true } },
        receipt: true,
      },
    }),
    prisma.order.count({ where }),
  ]);

  return NextResponse.json({
    orders,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), hasMore: skip + orders.length < total },
  });
}
