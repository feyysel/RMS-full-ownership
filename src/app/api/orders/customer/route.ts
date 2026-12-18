import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify, emitToTable } from "@/lib/notify";
import { invalidateCache, escapeRegExp } from "@/lib/cache";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limited = await rateLimit({ key: `customer-order:${ip}`, limit: 30, windowMs: 10 * 60 * 1000 });
    if (limited) return limited;

    const body = await req.json().catch(() => null);
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const items = Array.isArray(body?.items) ? body.items : [];
    const type = body?.type === "TAKEAWAY" ? "TAKEAWAY" : "DINE_IN";
    const note = typeof body?.note === "string" ? body.note.slice(0, 500) : null;
    const customerName = typeof body?.customerName === "string" ? body.customerName.trim().slice(0, 80) : "";

    if (!code) {
      return NextResponse.json({ error: "Table code is required" }, { status: 400 });
    }
    if (items.length === 0) {
      return NextResponse.json({ error: "Order must have at least one item" }, { status: 400 });
    }
    if (items.length > 50) {
      return NextResponse.json({ error: "Too many items in one order" }, { status: 400 });
    }

    const table = await prisma.table.findUnique({
      where: { code },
      include: { waiter: true },
    });

    if (!table) {
      return NextResponse.json({ error: "Invalid table code" }, { status: 404 });
    }

    const restaurantId = table.restaurantId;
    const normalizedItems: { menuItemId: string; quantity: number }[] = (items as unknown[]).map((raw) => {
      const item = raw as { menuItemId?: unknown; quantity?: unknown };
      return {
        menuItemId: typeof item?.menuItemId === "string" ? item.menuItemId : "",
        quantity: Math.min(99, Math.max(1, Math.floor(Number(item?.quantity) || 1))),
      };
    });
    if (normalizedItems.some((i) => !i.menuItemId)) {
      return NextResponse.json({ error: "Invalid order item" }, { status: 400 });
    }

    const menuIds = [...new Set(normalizedItems.map((i) => i.menuItemId))];
    const menuItems = await prisma.menuItem.findMany({
      where: { id: { in: menuIds }, restaurantId, available: true },
    });
    const menuMap = new Map(menuItems.map((m) => [m.id, m]));
    for (const id of menuIds) {
      if (!menuMap.has(id)) {
        return NextResponse.json({ error: "Menu item not found or unavailable" }, { status: 400 });
      }
    }

    const total = normalizedItems.reduce((sum: number, i) => {
      return sum + menuMap.get(i.menuItemId)!.price * i.quantity;
    }, 0);

    const order = await prisma.$transaction(async (tx) => {
      const lastOrder = await tx.order.findFirst({
        where: { restaurantId },
        orderBy: { orderNumber: "desc" },
        select: { orderNumber: true },
      });
      const orderNumber = (lastOrder?.orderNumber ?? 0) + 1;

      const created = await tx.order.create({
        data: {
          orderNumber,
          type,
          note: note ?? null,
          total,
          tableId: type === "DINE_IN" ? table.id : null,
          sourceTableCode: table.code,
          tableLabel:
            type === "DINE_IN" ? `Table ${table.number}` : `Takeaway ${customerName ? `- ${customerName}` : ""}`,
          waiterId: table.waiterId,
          restaurantId,
          items: {
            create: normalizedItems.map((i) => {
              const m = menuMap.get(i.menuItemId)!;
              return { menuItemId: m.id, name: m.name, price: m.price, quantity: i.quantity };
            }),
          },
        },
        include: {
          items: true,
          table: { select: { number: true, code: true } },
          waiter: { select: { id: true, name: true } },
        },
      });

      if (type === "DINE_IN") {
        await tx.table.update({ where: { id: table.id }, data: { status: "occupied" } });
      }
      return created;
    });

    invalidateCache(`^kitchen-queue:${escapeRegExp(restaurantId)}$`);
    invalidateCache(`^cashier-orders:${escapeRegExp(restaurantId)}$`);
    invalidateCache(`^waiter-orders:${escapeRegExp(restaurantId)}$`);
    invalidateCache(`^stats:${escapeRegExp(restaurantId)}$`);
    invalidateCache(`^tables:${escapeRegExp(restaurantId)}`);

    after(async () => {
      try {
        await notify({
          role: "CASHIER",
          restaurantId,
          type: "ORDER_NEW",
          title: `New order #${order.orderNumber}`,
          body: `${order.tableLabel} — ${order.items.reduce((s, i) => s + i.quantity, 0)} item(s). Take it out to generate the receipt.`,
          orderId: order.id,
          tableId: order.tableId ?? undefined,
        });
        await notify({
          role: "KITCHEN",
          restaurantId,
          type: "ORDER_NEW",
          title: `New order #${order.orderNumber}`,
          body: `${order.tableLabel} — ${order.items.reduce((s, i) => s + i.quantity, 0)} item(s)`,
          orderId: order.id,
          tableId: order.tableId ?? undefined,
        });

        if (table.waiterId) {
          await notify({
            userId: table.waiterId,
            restaurantId,
            type: "ORDER_CUSTOMER",
            title: `New order at Table ${table.number}`,
            body: `Order #${order.orderNumber} placed by customer.`,
            orderId: order.id,
            tableId: order.tableId ?? undefined,
          });
        }

        await emitToTable(table.code, "ORDER_UPDATE", {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          total: order.total,
          items: order.items.map((i) => ({ name: i.name, price: i.price, quantity: i.quantity })),
          createdAt: order.createdAt.toISOString(),
        });
      } catch (err) {
        console.error("customer order side-effect failed", err);
      }
    });

    return NextResponse.json({
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        total: order.total,
        tableLabel: order.tableLabel,
        items: order.items.map((i) => ({ id: i.id, name: i.name, price: i.price, quantity: i.quantity, status: i.status })),
        createdAt: order.createdAt,
      },
    });
  } catch (err) {
    console.error("customer order error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
