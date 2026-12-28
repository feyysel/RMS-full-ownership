import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRoles } from "@/lib/guard";
import { notify } from "@/lib/notify";
import { getCached, setCached, invalidateCache } from "@/lib/cache";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId)
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  const [items, categories] = await Promise.all([
    prisma.menuItem.findMany({
      where: { restaurantId: session.restaurantId },
      include: { category: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.category.findMany({
      where: { restaurantId: session.restaurantId },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return NextResponse.json({ items, categories });
}

export async function POST(req: Request) {
  const guard = await requireRoles(req, ["OWNER", "MANAGER"]);
  if ("response" in guard) return guard.response;
  const session = guard.session;
  if (!session.restaurantId)
    return NextResponse.json({ error: "No restaurant assigned" }, { status: 400 });

  try {
    const body = await req.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const description = typeof body?.description === "string" ? body.description.trim() : null;
    const ingredients = typeof body?.ingredients === "string" ? body.ingredients.trim() : "";
    const price = typeof body?.price === "number" && Number.isFinite(body.price) ? body.price : NaN;
    const imageUrl = typeof body?.imageUrl === "string" ? body.imageUrl : null;
    const categoryId = typeof body?.categoryId === "string" ? body.categoryId : null;
    const categoryName = typeof body?.categoryName === "string" ? body.categoryName.trim() : "";
    const available = typeof body?.available === "boolean" ? body.available : true;
    const isPopular = typeof body?.isPopular === "boolean" ? body.isPopular : false;

    if (!name || !Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: "Valid name and price are required" }, { status: 400 });
    }

    let resolvedCategoryId = categoryId;
    if (resolvedCategoryId) {
      const category = await prisma.category.findFirst({
        where: { id: resolvedCategoryId, restaurantId: session.restaurantId },
        select: { id: true },
      });
      if (!category) return NextResponse.json({ error: "Category not found" }, { status: 400 });
      resolvedCategoryId = category.id;
    }

    if (categoryName) {
      const existing = await prisma.category.findUnique({
        where: { restaurantId_name: { restaurantId: session.restaurantId, name: categoryName } },
      });
      if (existing) resolvedCategoryId = existing.id;
      else {
        const created = await prisma.category.create({
          data: {
            name: categoryName.slice(0, 80),
            restaurantId: session.restaurantId,
            sortOrder: 0,
          },
        });
        resolvedCategoryId = created.id;
      }
    }

    const item = await prisma.menuItem.create({
      data: {
        name: name.slice(0, 120),
        description,
        ingredients,
        price,
        imageUrl,
        available,
        isPopular,
        categoryId: resolvedCategoryId,
        restaurantId: session.restaurantId,
      },
    });

    await notify({
      role: "WAITER",
      restaurantId: session.restaurantId,
      type: "MENU_UPDATE",
      title: "Menu updated",
      body: `"${item.name}" was added to the menu.`,
    });

    return NextResponse.json({ item });
  } catch (err) {
    console.error("create menu item error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
