/**
 * Web Push Notifications Module
 * 
 * Full push notification system using web-push library.
 * Manages subscriptions via Drizzle ORM with TiDB.
 * PRIMARY notification channel (replaces SMS for real-time alerts).
 */
import { eq, and } from "drizzle-orm";
import { getDb } from "./db";
import { pushSubscriptions } from "../drizzle/schema";
import webpush from "web-push";

// Configure VAPID keys on module load
const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:ibewtrampguide@gmail.com";

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
}

/**
 * Check if web push is configured
 */
export function isWebPushConfigured(): boolean {
  return !!(VAPID_PUBLIC && VAPID_PRIVATE);
}

/**
 * Get VAPID public key for client-side subscription
 */
export function getVapidPublicKey(): string {
  return VAPID_PUBLIC;
}

/**
 * Save a push subscription for a user
 */
export async function savePushSubscription(
  userId: number,
  endpoint: string,
  p256dh: string,
  auth: string
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const existing = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions)
    .where(and(
      eq(pushSubscriptions.userId, userId),
      eq(pushSubscriptions.endpoint, endpoint)
    ))
    .limit(1);
  if (existing.length > 0) {
    await db.update(pushSubscriptions)
      .set({ p256dh, auth })
      .where(eq(pushSubscriptions.id, existing[0].id));
  } else {
    await db.insert(pushSubscriptions).values({
      userId,
      endpoint,
      p256dh,
      auth,
    });
  }
}

/**
 * Get all push subscriptions for a user
 */
export async function getUserPushSubscriptions(userId: number): Promise<Array<{
  endpoint: string;
  p256dh: string;
  auth: string;
}>> {
  const db = await getDb();
  if (!db) return [];
  const data = await db.select({
    endpoint: pushSubscriptions.endpoint,
    p256dh: pushSubscriptions.p256dh,
    auth: pushSubscriptions.auth,
  }).from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return data.map(d => ({
    endpoint: d.endpoint as string,
    p256dh: d.p256dh as string,
    auth: d.auth,
  }));
}

/**
 * Remove a push subscription
 */
export async function removePushSubscription(userId: number, endpoint: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(pushSubscriptions)
    .where(and(
      eq(pushSubscriptions.userId, userId),
      eq(pushSubscriptions.endpoint, endpoint)
    ));
}

/**
 * Get all push subscriptions (for broadcast notifications)
 */
export async function getAllPushSubscriptions(): Promise<Array<{
  userId: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}>> {
  const db = await getDb();
  if (!db) return [];
  const data = await db.select().from(pushSubscriptions);
  return data.map(d => ({
    userId: d.userId,
    endpoint: d.endpoint as string,
    p256dh: d.p256dh as string,
    auth: d.auth,
  }));
}

/**
 * Send a push notification to a specific user
 * Returns the number of successful deliveries
 */
export async function sendPushNotification(
  userId: number,
  payload: {
    title: string;
    body: string;
    icon?: string;
    badge?: string;
    tag?: string;
    url?: string;
    data?: Record<string, unknown>;
  }
): Promise<number> {
  if (!isWebPushConfigured()) {
    console.warn("[WebPush] VAPID keys not configured, skipping push");
    return 0;
  }

  const subscriptions = await getUserPushSubscriptions(userId);
  if (subscriptions.length === 0) {
    console.log("[WebPush] No subscriptions for user " + userId);
    return 0;
  }

  const notificationPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: payload.icon || "/icons/icon-192x192.png",
    badge: payload.badge || "/icons/icon-72x72.png",
    tag: payload.tag || "tramp-guide-notification",
    data: {
      url: payload.url || "/",
      ...payload.data,
    },
  });

  let successCount = 0;
  const failedEndpoints: string[] = [];

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        notificationPayload,
        { TTL: 86400 }
      );
      successCount++;
    } catch (err: any) {
      if (err.statusCode === 410 || err.statusCode === 404) {
        failedEndpoints.push(sub.endpoint);
      }
      console.error("[WebPush] Failed to send to user " + userId + ":", err.statusCode || err.message);
    }
  }

  // Clean up expired subscriptions
  if (failedEndpoints.length > 0) {
    for (const endpoint of failedEndpoints) {
      await removePushSubscription(userId, endpoint);
    }
    console.log("[WebPush] Removed " + failedEndpoints.length + " expired subscriptions for user " + userId);
  }

  console.log("[WebPush] Sent to user " + userId + ": " + successCount + "/" + subscriptions.length + " delivered");
  return successCount;
}

/**
 * Send a push notification to ALL subscribed users (broadcast)
 */
export async function broadcastPushNotification(
  payload: {
    title: string;
    body: string;
    icon?: string;
    badge?: string;
    tag?: string;
    url?: string;
    data?: Record<string, unknown>;
  }
): Promise<{ sent: number; failed: number }> {
  if (!isWebPushConfigured()) {
    console.warn("[WebPush] VAPID keys not configured, skipping broadcast");
    return { sent: 0, failed: 0 };
  }

  const allSubs = await getAllPushSubscriptions();
  if (allSubs.length === 0) return { sent: 0, failed: 0 };

  const notificationPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: payload.icon || "/icons/icon-192x192.png",
    badge: payload.badge || "/icons/icon-72x72.png",
    tag: payload.tag || "tramp-guide-broadcast",
    data: {
      url: payload.url || "/",
      ...payload.data,
    },
  });

  let sent = 0;
  let failed = 0;
  const expiredEndpoints: Array<{ userId: number; endpoint: string }> = [];

  for (const sub of allSubs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        notificationPayload,
        { TTL: 86400 }
      );
      sent++;
    } catch (err: any) {
      failed++;
      if (err.statusCode === 410 || err.statusCode === 404) {
        expiredEndpoints.push({ userId: sub.userId, endpoint: sub.endpoint });
      }
    }
  }

  for (const { userId, endpoint } of expiredEndpoints) {
    await removePushSubscription(userId, endpoint);
  }

  console.log("[WebPush] Broadcast: " + sent + " sent, " + failed + " failed, " + expiredEndpoints.length + " expired removed");
  return { sent, failed };
}

/**
 * Send a test push notification (for the test button in settings)
 */
export async function sendTestPush(userId: number): Promise<boolean> {
  const count = await sendPushNotification(userId, {
    title: "TRAMP GUIDE",
    body: "Push notifications are working! You will receive job calls, storm alerts, and resign reminders here.",
    tag: "test-notification",
    url: "/dashboard",
  });
  return count > 0;
}
