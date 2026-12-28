import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getCached, setCached } from "@/lib/cache";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ user: null });

  const key = `me:${session.id}`;
  const cached = getCached<{ user: unknown }>(key);
  if (cached) {
    return NextResponse.json(cached, { headers: { "Cache-Control": "private, max-age=15, stale-while-revalidate=60" } });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      name: true,
      phone: true,
      role: true,
      restaurantId: true,
      restaurant: { select: { id: true, name: true, theme: true, logoUrl: true } },
    },
  });

  const payload = { user };
  setCached(key, payload, 15_000);
  return NextResponse.json(payload, { headers: { "Cache-Control": "private, max-age=15, stale-while-revalidate=60" } });
}
