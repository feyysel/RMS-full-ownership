import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";
import { invalidateCache } from "@/lib/cache";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function PATCH(req: Request, ctx: Ctx) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  const { id } = await ctx.params;

  const existing = await prisma.expense.findUnique({ where: { id } });
  if (!existing || existing.restaurantId !== session.restaurantId) {
    return NextResponse.json({ error: "Expense not found" }, { status: 404 });
  }

  try {
    const body = await req.json().catch(() => null);
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const category = typeof body?.category === "string" ? body.category.trim().slice(0, 80) : null;
    const amount = typeof body?.amount === "number" ? body.amount : Number(body?.amount);
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : null;
    const incurredAt = parseDate(typeof body?.incurredAt === "string" ? body.incurredAt : null);

    if (!title) return NextResponse.json({ error: "Expense title is required" }, { status: 400 });
    if (title.length > 120) return NextResponse.json({ error: "Title is too long" }, { status: 400 });
    if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Amount must be greater than 0" }, { status: 400 });
    if (amount > 100000000) return NextResponse.json({ error: "Amount is too large" }, { status: 400 });
    if (!incurredAt) return NextResponse.json({ error: "Valid date is required" }, { status: 400 });

    const expense = await prisma.expense.update({
      where: { id },
      data: {
        title,
        category: category || null,
        amount: Math.round(amount * 100) / 100,
        note: note || null,
        incurredAt,
      },
      include: { createdBy: { select: { id: true, name: true } } },
    });

    invalidateCache(`^expenses:${session.restaurantId}:`);
    invalidateCache(`^report:${session.restaurantId}:`);
    return NextResponse.json({ expense });
  } catch (err) {
    console.error("update expense error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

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
