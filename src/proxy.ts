import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const PROTECTED_PREFIXES = ["/manager", "/kitchen", "/waiter", "/cashier", "/app", "/account"];

function getSecret() {
  const raw = process.env.SESSION_SECRET;
  if (raw) {
    if (process.env.NODE_ENV === "production" && raw.length < 32) {
      throw new Error("SESSION_SECRET must be at least 32 characters in production.");
    }
    return new TextEncoder().encode(raw);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET is required in production.");
  }
  return new TextEncoder().encode("rms-dev-secret-change-me");
}

async function hasValidSession(token: string | undefined) {
  if (!token) return false;
  try {
    await jwtVerify(token, getSecret());
    return true;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("rms_session")?.value;
  const authenticated = await hasValidSession(token);

  const protectedPath = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  if (protectedPath && !authenticated) {
    const url = new URL("/login", request.url);
    url.searchParams.set("from", pathname);
    const res = NextResponse.redirect(url);
    if (token) res.cookies.delete("rms_session");
    return res;
  }

  if (authenticated && (pathname === "/login" || pathname === "/")) {
    return NextResponse.redirect(new URL("/app", request.url));
  }

  const res = NextResponse.next();
  res.headers.set("X-DNS-Prefetch-Control", "on");
  res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  return res;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|uploads|table/).*)"],
};
