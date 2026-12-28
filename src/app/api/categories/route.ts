import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";
import { invalidateCache } from "@/lib/cache";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId)
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  try {
    const body = await req.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name)
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    if (name.length > 80)
      return NextResponse.json({ error: "Category name is too long" }, { status: 400 });

    const existing = await prisma.category.findUnique({
      where: { restaurantId_name: { restaurantId: session.restaurantId, name } },
    });
    if (existing)
      return NextResponse.json({ error: "Category already exists" }, { status: 409 });

    const category = await prisma.category.create({
      data: { name, restaurantId: session.restaurantId },
    });
    invalidateCache(`^menu:${session.restaurantId}`);
    invalidateCache('^public-menu:');
    return NextResponse.json({ category });
  } catch (err) {
    console.error("create category error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
