import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { createSession } from "@/lib/session";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limited = await rateLimit({ key: `setup:${ip}`, limit: 10, windowMs: 60 * 60 * 1000 });
    if (limited) return limited;

    const existingUsers = await prisma.user.count();
    if (existingUsers > 0) {
      return NextResponse.json({ error: "Setup has already been completed" }, { status: 409 });
    }

    const body = await req.json().catch(() => null);
    const restaurantName = typeof body?.restaurantName === "string" ? body.restaurantName.trim() : "";
    const ownerName = typeof body?.ownerName === "string" ? body.ownerName.trim() : "";
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!restaurantName || !ownerName || !phone || !password) {
      return NextResponse.json({ error: "All fields are required" }, { status: 400 });
    }
    if (restaurantName.length > 120 || ownerName.length > 100 || phone.length > 30) {
      return NextResponse.json({ error: "One or more fields are too long" }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const count = await tx.user.count();
      if (count > 0) throw new Error("ALREADY_SETUP");

      const restaurant = await tx.restaurant.create({
        data: {
          name: restaurantName,
        },
      });

      const user = await tx.user.create({
        data: {
          name: ownerName,
          phone,
          passwordHash: await hashPassword(password),
          role: "OWNER",
          restaurantId: restaurant.id,
        },
      });

      return { restaurant, user };
    });

    await createSession({
      id: result.user.id,
      name: result.user.name,
      phone: result.user.phone,
      role: result.user.role,
      restaurantId: result.user.restaurantId,
    });

    return NextResponse.json({
      ok: true,
      user: {
        id: result.user.id,
        name: result.user.name,
        phone: result.user.phone,
        role: result.user.role,
        restaurantId: result.restaurant.id,
        restaurantName: result.restaurant.name,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === "ALREADY_SETUP") {
      return NextResponse.json({ error: "Setup has already been completed" }, { status: 409 });
    }
    console.error("setup error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
