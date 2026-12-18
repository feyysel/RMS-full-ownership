import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { requireRoles } from "@/lib/guard";
import { emitOwner, notify } from "@/lib/notify";
import { treeRestaurantIds } from "@/lib/restaurant-tree";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function canManage(
  sessionRole: string,
  sessionRestaurantId: string | null,
  targetRestaurantId: string | null,
  targetRole: string
): Promise<boolean> {
  if (!sessionRestaurantId || !targetRestaurantId) return false;
  if (targetRole === "OWNER") return false;
  if (sessionRole === "MANAGER") {
    return (
      targetRestaurantId === sessionRestaurantId &&
      (targetRole === "WAITER" || targetRole === "KITCHEN" || targetRole === "CASHIER")
    );
  }
  if (sessionRole === "OWNER") {
    const treeIds = await treeRestaurantIds(sessionRestaurantId);
    return treeIds.includes(targetRestaurantId);
  }
  return false;
}

export async function PATCH(req: Request, ctx: Ctx) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  const { id } = await ctx.params;

  try {
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

    if (!(await canManage(session.role, session.restaurantId, target.restaurantId, target.role))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const data: Record<string, unknown> = {};

    if (typeof body?.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 100);
    if (typeof body?.phone === "string" && body.phone.trim()) data.phone = body.phone.trim().slice(0, 30);
    if (typeof body?.password === "string") {
      if (body.password.length < 6) {
        return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
      }
      data.passwordHash = await hashPassword(body.password);
    }
    if (typeof body?.isActive === "boolean" && target.role !== "OWNER")
      data.isActive = body.isActive;
    if (
      typeof body.restaurantId === "string" &&
      session.role === "OWNER" &&
      body.restaurantId !== target.restaurantId
    ) {
      const treeIds = await treeRestaurantIds(session.restaurantId!);
      if (!treeIds.includes(body.restaurantId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      data.restaurantId = body.restaurantId;
    }

    const user = await prisma.user.update({ where: { id }, data });

    await emitOwner("USER_UPDATED", { id: user.id, isActive: user.isActive });
    await notify({
      role: "OWNER",
      restaurantId: user.restaurantId,
      type: "USER_UPDATED",
      title: "Employee updated",
      body: `${user.name}'s account has been updated.`,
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
    console.error("update user error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  const { id } = await ctx.params;

  try {
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

    if (target.role === "OWNER") {
      return NextResponse.json({ error: "Cannot delete the owner account" }, { status: 400 });
    }
    if (!(await canManage(session.role, session.restaurantId, target.restaurantId, target.role))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.user.delete({ where: { id } });
    await emitOwner("USER_DELETED", { id });
    await notify({
      role: "OWNER",
      restaurantId: target.restaurantId,
      type: "USER_DELETED",
      title: "Employee removed",
      body: `${target.name} has been removed from your team.`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("delete user error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
