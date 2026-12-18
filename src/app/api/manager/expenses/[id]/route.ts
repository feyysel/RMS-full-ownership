import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";
import { invalidateCache } from "@/lib/cache";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: Request, ctx: Ctx) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  const { id } = await ctx.params;

  const existing = await prisma.expense.findUnique({ where: { id } });
  if (!existing || existing.restaurantId !== session.restaurantId) {
    return NextResponse.json({ error: "Expense not found" }, { status: 404 });
  }

  await prisma.expense.delete({ where: { id } });
  invalidateCache(`^expenses:${session.restaurantId}:`);
    invalidateCache(`^report:${session.restaurantId}:`);
  return NextResponse.json({ ok: true });
}
