import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { requireRoles } from "@/lib/guard";
import { emitOwner, notify } from "@/lib/notify";
import { treeRestaurantIds } from "@/lib/restaurant-tree";

export const runtime = "nodejs";

const ASSIGNABLE_ROLES: Record<string, string> = {
  MANAGER: "MANAGER",
  CASHIER: "CASHIER",
  KITCHEN: "KITCHEN",
  WAITER: "WAITER",
};

export async function POST(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;

  if (!session.restaurantId) {
    return NextResponse.json(
      { error: "You are not assigned to a restaurant" },
      { status: 400 }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const role = typeof body?.role === "string" ? body.role : "";
    const restaurantId = typeof body?.restaurantId === "string" ? body.restaurantId : undefined;

    if (!name || !phone || !password || !ASSIGNABLE_ROLES[role]) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    if (name.length > 100 || phone.length > 30) {
      return NextResponse.json({ error: "Invalid name or phone number" }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
    }

    if (role === "MANAGER" && session.role !== "OWNER") {
      return NextResponse.json({ error: "Only the owner can create manager accounts" }, { status: 403 });
    }

    let targetRestaurantId: string;
    if (session.role === "MANAGER") {
      targetRestaurantId = session.restaurantId;
    } else if (restaurantId && restaurantId !== session.restaurantId) {
      const treeIds = await treeRestaurantIds(session.restaurantId);
      if (!treeIds.includes(restaurantId)) {
        return NextResponse.json(
          { error: "You do not have access to this restaurant" },
          { status: 403 }
        );
      }
      targetRestaurantId = restaurantId;
    } else {
      targetRestaurantId = session.restaurantId;
    }

    const exists = await prisma.user.findUnique({
      where: { phone },
    });
    if (exists) {
      return NextResponse.json({ error: "Phone number already in use" }, { status: 409 });
    }

    const user = await prisma.user.create({
      data: {
        name,
        phone,
        passwordHash: await hashPassword(password),
        role: role as "MANAGER" | "CASHIER" | "KITCHEN" | "WAITER",
        restaurantId: targetRestaurantId,
      },
    });

    await emitOwner("USER_CREATED", { id: user.id, name: user.name, role: user.role });
    await notify({
      role: "OWNER",
      restaurantId: targetRestaurantId,
      type: "USER_CREATED",
      title: "New employee added",
      body: `${user.name} (${user.role.toLowerCase()}) has been added to your team.`,
    });

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
        restaurantId: user.restaurantId,
      },
    });
  } catch (err) {
    console.error("create user error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;

  if (!session.restaurantId) {
    return NextResponse.json(
      { error: "You are not assigned to a restaurant" },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const pageRaw = url.searchParams.get("page");
  const limitRaw = url.searchParams.get("limit");
  const page = pageRaw ? Math.max(1, Number(pageRaw) || 1) : null;
  const limit = limitRaw ? Math.min(100, Math.max(1, Number(limitRaw) || 20)) : (pageRaw ? 20 : null);
  const skip = page && limit ? (page - 1) * limit : undefined;
  const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
  const roleFilter = (url.searchParams.get("role") || "").trim().toUpperCase();

  let where: Record<string, unknown>;
  if (session.role === "OWNER") {
    const treeIds = await treeRestaurantIds(session.restaurantId);
    where = { restaurantId: { in: treeIds } };
  } else {
    where = { restaurantId: session.restaurantId, role: { in: ["WAITER", "KITCHEN", "CASHIER"] } };
  }
  if (q) {
    where.AND = [
      { OR: [
        { name: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
      ] }
    ];
  }
  if (roleFilter && ["OWNER","MANAGER","WAITER","KITCHEN","CASHIER"].includes(roleFilter)) {
    if (session.role === "MANAGER" && !["WAITER","KITCHEN","CASHIER"].includes(roleFilter)) {
      // ignore forbidden role filter for manager
    } else {
      where.role = roleFilter;
    }
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      include: { restaurant: { select: { id: true, name: true } } },
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
      ...(skip !== undefined ? { skip } : {}),
      ...(limit ? { take: limit } : {}),
    }),
    prisma.user.count({ where }),
  ]);

  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt,
      restaurantId: u.restaurantId,
      restaurantName: u.restaurant?.name ?? null,
    })),
    pagination: { page: page ?? 1, limit: limit ?? total, total, totalPages: limit ? Math.max(1, Math.ceil(total / limit)) : 1, hasMore: limit && page ? (skip! + users.length < total) : false },
  });
}
