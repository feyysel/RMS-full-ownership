import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  try {
    const users = await prisma.user.count();
    return NextResponse.json({ needsSetup: users === 0 });
  } catch (err) {
    console.error("setup status error", err);
    return NextResponse.json({ needsSetup: false });
  }
}
