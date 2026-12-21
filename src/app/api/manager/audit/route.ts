import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AUDIT_TYPES = [
  "ORDER_PAYMENT",
  "ORDER_VOIDED",
  "ORDER_REFUND_REQUESTED",
  "ORDER_REFUND_APPROVED",
  "ORDER_REFUND_DENIED",
];

const TYPE_LABEL: Record<string, string> = {
  ORDER_PAYMENT: "Payment",
  ORDER_VOIDED: "Void",
  ORDER_REFUND_REQUESTED: "Refund requested",
  ORDER_REFUND_APPROVED: "Refund approved",
  ORDER_REFUND_DENIED: "Refund denied",
};

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["MANAGER", "OWNER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId)
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  const url = new URL(req.url);
  const daysParam = url.searchParams.get("days");
  const days = daysParam ? Math.max(1, Math.min(365, Number(daysParam) || 30)) : 30;
  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");
  const action = (url.searchParams.get("type") || url.searchParams.get("action") || "").trim();
  const method = (url.searchParams.get("method") || url.searchParams.get("paymentMethod") || "").trim().toUpperCase();
  const q = (url.searchParams.get("q") || "").trim().slice(0, 80);

  let from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  let to: Date | undefined;
  if (fromParam) { const d = new Date(fromParam); if (!Number.isNaN(d.getTime())) { d.setHours(0,0,0,0); from = d; } }
  if (toParam) { const d = new Date(toParam); if (!Number.isNaN(d.getTime())) { d.setHours(23,59,59,999); to = d; } }

  const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || "20") || 20));
  const skip = (page - 1) * limit;

  const andFilters: any[] = [];
  if (action && AUDIT_TYPES.includes(action)) andFilters.push({ type: action });
  if (method) andFilters.push({ payload: { path: ["paymentMethod"], equals: method } });
  if (q) {
    const qOr: any[] = [
      { payload: { path: ["by"], string_contains: q } },
      { payload: { path: ["reason"], string_contains: q } },
      { payload: { path: ["tableLabel"], string_contains: q } },
      { payload: { path: ["paymentMethod"], string_contains: q.toUpperCase() } },
    ];
    const n = Number(q);
    if (Number.isFinite(n) && n > 0) qOr.push({ payload: { path: ["orderNumber"], equals: n } });
    andFilters.push({ OR: qOr });
  }

  const where: any = {
    scope: "restaurant",
    scopeId: session.restaurantId,
    type: action && AUDIT_TYPES.includes(action) ? action : { in: AUDIT_TYPES },
    createdAt: { gte: from, ...(to ? { lte: to } : {}) },
    ...(andFilters.length ? { AND: andFilters } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.eventLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.eventLog.count({ where }),
  ]);

  return NextResponse.json({
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), hasMore: skip + rows.length < total },
    events: rows.map((e) => {
      const p = (e.payload ?? {}) as Record<string, unknown>;
      return {
        id: e.id,
        type: e.type,
        label: TYPE_LABEL[e.type] ?? e.type,
        createdAt: e.createdAt.toISOString(),
        actor: typeof p.by === "string" ? p.by : null,
        actorId: typeof p.byId === "string" ? p.byId : null,
        orderNumber: typeof p.orderNumber === "number" ? p.orderNumber : null,
        orderId: typeof p.orderId === "string" ? p.orderId : null,
        tableLabel: typeof p.tableLabel === "string" ? p.tableLabel : null,
        amount: typeof p.amount === "number" ? p.amount : typeof p.total === "number" ? p.total : null,
        paymentMethod: typeof p.paymentMethod === "string" ? p.paymentMethod : null,
        reason: typeof p.reason === "string" ? p.reason : null,
        detail: p,
      };
    }),
  });
}
