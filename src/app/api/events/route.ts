import { prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { subscribeEvents } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Scopes = {
  owner: boolean;
  userId: string | null;
  restaurantId: string | null;
  tableCode: string | null;
};

async function resolveScopes(req: Request): Promise<{ scopes: Scopes } | { error: Response }> {
  const url = new URL(req.url);
  const session = await getSessionFromRequest(req);

  const owner = url.searchParams.get("owner") === "1" || url.searchParams.get("owner") === "true";
  const userId = url.searchParams.get("user");
  const restaurantId = url.searchParams.get("restaurant");
  const tableCode = url.searchParams.get("table");

  if (owner) {
    if (session?.role !== "OWNER") {
      return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    }
  }

  if (userId) {
    const allowed = session?.id === userId || session?.role === "OWNER";
    if (!allowed) return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  if (restaurantId) {
    const allowed = !!session && (session.role === "OWNER" || session.restaurantId === restaurantId);
    if (!allowed) return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  if (tableCode) {
    const table = await prisma.table.findUnique({
      where: { code: tableCode },
      select: { id: true, restaurantId: true },
    });
    if (!table) return { error: Response.json({ error: "Invalid table code" }, { status: 404 }) };

    // Staff sessions may only subscribe to tables in their own restaurant.
    if (session && session.role !== "OWNER" && session.restaurantId !== table.restaurantId) {
      return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    }
  }

  return {
    scopes: {
      owner,
      userId: userId || null,
      restaurantId: restaurantId || null,
      tableCode: tableCode || null,
    },
  };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const isSSE = url.searchParams.get("sse") === "1";

  const resolved = await resolveScopes(req);
  if ("error" in resolved) return resolved.error;
  const { scopes } = resolved;

  if (isSSE) {
    return handleSSE(req, scopes);
  }

  const sinceParam = url.searchParams.get("since");
  const since = sinceParam ? new Date(sinceParam).getTime() : Date.now() - 1000;
  const now = Date.now();
  const lowerBound = new Date(now - 5 * 60 * 1000);
  const sinceDate = new Date(Math.max(Number.isFinite(since) ? since : now - 1000, lowerBound.getTime()));

  const or: Record<string, unknown>[] = [];
  if (scopes.owner) or.push({ scope: "owner" });
  if (scopes.userId) or.push({ scope: "user", scopeId: scopes.userId });
  if (scopes.restaurantId) or.push({ scope: "restaurant", scopeId: scopes.restaurantId });
  if (scopes.tableCode) or.push({ scope: "table", scopeId: scopes.tableCode });

  try {
    if (or.length === 0) {
      return Response.json({ now: new Date(now).toISOString(), events: [] });
    }

    const rows = await prisma.eventLog.findMany({
      where: {
        createdAt: { gt: sinceDate },
        OR: or,
      },
      orderBy: { createdAt: "asc" },
      take: 100,
      select: {
        id: true,
        scope: true,
        scopeId: true,
        type: true,
        payload: true,
        createdAt: true,
      },
    });

    return Response.json({
      now: new Date(now).toISOString(),
      events: rows.map((e) => ({
        id: e.id,
        scope: e.scope,
        scopeId: e.scopeId,
        type: e.type,
        payload: e.payload,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("events poll error", err);
    return Response.json({ error: "Something went wrong" }, { status: 500 });
  }
}

function buildChannelKeys(scopes: Scopes): string[] {
  const keys: string[] = [];
  if (scopes.owner) keys.push("owner");
  if (scopes.restaurantId) keys.push(`r:${scopes.restaurantId}`);
  if (scopes.userId) keys.push(`u:${scopes.userId}`);
  if (scopes.tableCode) keys.push(`t:${scopes.tableCode}`);
  return keys;
}

function handleSSE(_req: Request, scopes: Scopes) {
  const channelKeys = buildChannelKeys(scopes);

  const encoder = new TextEncoder();
  let cancelled = false;
  let keepAliveTimer: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    start(controller) {
      const send = (data: string) => {
        if (cancelled) return;
        try {
          controller.enqueue(encoder.encode(data));
        } catch {}
      };

      send(`data: ${JSON.stringify({ type: "connected", channelKeys })}\n\n`);

      keepAliveTimer = setInterval(() => {
        send(`: keepalive ${Date.now()}\n\n`);
      }, 15_000);

      const unsubs = channelKeys.map((channelKey) =>
        subscribeEvents(channelKey, (event: unknown) => {
          send(`data: ${JSON.stringify(event)}\n\n`);
        })
      );

      _req.signal.addEventListener("abort", () => {
        cancelled = true;
        if (keepAliveTimer) clearInterval(keepAliveTimer);
        unsubs.forEach((u) => u());
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cancelled = true;
      if (keepAliveTimer) clearInterval(keepAliveTimer);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
