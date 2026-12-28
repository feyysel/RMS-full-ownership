import webpush from "web-push";
import { prisma } from "@/lib/prisma";

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@restaurant-system.com";

let vapidReady = false;
function ensureVapid() {
  if (vapidReady) return true;
  const pub = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY || VAPID_PRIVATE_KEY;
  const sub = process.env.VAPID_SUBJECT || VAPID_SUBJECT;
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails(sub, pub, priv);
    vapidReady = true;
    return true;
  } catch (err) {
    console.error("VAPID setup failed:", err);
    return false;
  }
}

export function getVapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY || null;
}

type PushPayload = {
  title: string;
  body: string;
  tag?: string;
  url?: string;
};

export async function sendPushToUser(userId: string, payload: PushPayload) {
  if (!ensureVapid()) {
    console.warn("Push skipped: VAPID not configured");
    return;
  }

  const subs = await prisma.pushSubscription.findMany({
    where: { userId },
  });

  if (subs.length === 0) {
    console.info(`Push skipped: no subscriptions for user ${userId}`);
    return;
  }

  await sendPushToSubscriptions(subs, payload);
}

export async function sendPushToRole(
  role: string,
  restaurantId: string | null,
  payload: PushPayload
) {
  if (!ensureVapid()) {
    console.warn("Push skipped: VAPID not configured");
    return;
  }

  const where = {
    user: {
      role: role as "OWNER" | "MANAGER" | "KITCHEN" | "WAITER" | "CASHIER",
      isActive: true,
      ...(restaurantId ? { restaurantId } : {}),
    },
  };

  const subs = await prisma.pushSubscription.findMany({ where });

  if (subs.length === 0) {
    console.info(`Push skipped: no subscriptions for role ${role} restaurant ${restaurantId ?? "any"}`);
    return;
  }

  await sendPushToSubscriptions(subs, payload);
}

async function sendPushToSubscriptions(
  subs: { id: string; endpoint: string; p256dh: string; auth: string }[],
  payload: PushPayload
) {
  const failedIds: string[] = [];

  const results = await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload)
        );
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        const message = err instanceof Error ? err.message : String(err);
        if (statusCode === 404 || statusCode === 410) {
          failedIds.push(sub.id);
        } else {
          console.error("Push send failed:", statusCode, message);
        }
        throw err;
      }
    })
  );

  if (failedIds.length > 0) {
    await prisma.pushSubscription.deleteMany({
      where: { id: { in: failedIds } },
    }).catch(() => {});
  }

  const ok = results.filter((r) => r.status === "fulfilled").length;
  const fail = results.length - ok;
  if (fail > 0) console.warn(`Push results: ${ok} sent, ${fail} failed`);

  return results;
}
