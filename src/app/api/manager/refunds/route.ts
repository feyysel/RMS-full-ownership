import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["MANAGER", "OWNER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId)
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || "10") || 10));
  const skip = (page - 1) * limit;
  const where = {
    restaurantId: session.restaurantId,
    refundStatus: "REQUESTED" as const,
    refunded: false,
  };

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { refundRequestedAt: "desc" },
      skip,
      take: limit,
      include: {
        items: { select: { id: true, name: true, quantity: true, price: true } },
        receipt: { select: { total: true, paymentMethod: true, paidAt: true } },
        cashier: { select: { id: true, name: true } },
        waiter: { select: { id: true, name: true } },
        table: { select: { number: true } },
      },
    }),
    prisma.order.count({ where }),
  ]);

  return NextResponse.json({
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), hasMore: skip + orders.length < total },
    refunds: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      tableLabel: o.tableLabel,
      total: o.receipt?.total ?? o.total,
      paymentMethod: o.paymentMethod ?? o.receipt?.paymentMethod ?? null,
      paidAt: (o.paidAt ?? o.receipt?.paidAt)?.toISOString() ?? null,
      reason: o.refundReason ?? null,
      requestedAt: o.refundRequestedAt?.toISOString() ?? null,
      requestedBy: o.cashier?.name ?? null,
      requestedById: o.cashier?.id ?? null,
      waiterName: o.waiter?.name ?? null,
      items: o.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price })),
    })),
  });
}
