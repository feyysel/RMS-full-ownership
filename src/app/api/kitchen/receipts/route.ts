import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";
import type { Prisma } from "@/generated/prisma/client";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["KITCHEN", "MANAGER", "OWNER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId)
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || "10") || 10));
  const skip = (page - 1) * limit;

  const where: Prisma.ReceiptWhereInput = {
    restaurantId: session.restaurantId,
    order: {
      status: { in: ["ACCEPTED", "COOKING", "READY", "SERVED", "COMPLETED"] },
    },
    ...(session.role === "KITCHEN" ? { kitchenId: session.id } : {}),
  };

  const [receipts, total] = await Promise.all([
    prisma.receipt.findMany({
      where,
      include: {
        order: {
          include: {
            table: { select: { number: true } },
            waiter: { select: { id: true, name: true } },
            cashier: { select: { id: true, name: true } },
          },
        },
        kitchen: { select: { id: true, name: true } },
      },
      orderBy: { generatedAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.receipt.count({ where }),
  ]);

  return NextResponse.json({
    receipts: receipts.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderNumber: r.order.orderNumber,
      tableLabel: r.order.tableLabel,
      type: r.order.type,
      items: JSON.parse(r.items) as {
        name: string;
        price: number;
        quantity: number;
      }[],
      subtotal: r.subtotal,
      tax: r.tax,
      total: r.total,
      kitchenName: r.kitchen?.name ?? "Kitchen",
      cashierName: r.order.cashier?.name ?? "Cashier",
      waiterName: r.order.waiter?.name ?? "—",
      generatedAt: r.generatedAt,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), hasMore: skip + receipts.length < total },
  });
}
