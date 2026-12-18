import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
    const p256dh = typeof body?.p256dh === "string" ? body.p256dh : "";
    const auth = typeof body?.auth === "string" ? body.auth : "";
    if (!endpoint || !p256dh || !auth) {
      return NextResponse.json(
        { error: "Invalid subscription" },
        { status: 400 }
      );
    }
    if (endpoint.length > 2048 || p256dh.length > 512 || auth.length > 256) {
      return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
    }
    try {
      const parsed = new URL(endpoint);
      if (parsed.protocol !== "https:") {
        return NextResponse.json({ error: "Invalid subscription endpoint" }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid subscription endpoint" }, { status: 400 });
    }

    const userAgent = req.headers.get("user-agent")?.slice(0, 255) || null;

    const existing = await prisma.pushSubscription.findFirst({
      where: { endpoint },
    });

    if (existing) {
      // Rebind endpoint to the current authenticated user (same browser may switch users).
      await prisma.pushSubscription.update({
        where: { id: existing.id },
        data: { p256dh, auth, userId: session.id, restaurantId: session.restaurantId, userAgent },
      });
    } else {
      await prisma.pushSubscription.create({
        data: {
          endpoint,
          p256dh,
          auth,
          userId: session.id,
          restaurantId: session.restaurantId,
          userAgent,
        },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("push subscribe error", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
