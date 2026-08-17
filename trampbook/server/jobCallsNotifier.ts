/**
 * Job Calls Notifier Module
 * 
 * Sends notifications when new job calls are found.
 * Uses Drizzle ORM with TiDB for notification storage.
 * Migrated from Supabase REST API.
 */
import { eq, and, desc } from "drizzle-orm";
import { getDb, getUserProfile } from "./db";
import { notifications, users, userWatchList } from "../drizzle/schema";
import { getUsersWatchingLocal } from "./watchListDb";
import { sendEmail } from "./emailService";
import { sendJobCallsSms, isTwilioConfigured } from "./twilioSms";
import { sendPushNotification, isWebPushConfigured } from "./webPush";
// Extended ScrapeResult shape (includes city/state/jobBoardUrl added by scheduler)
interface ScrapeResult {
  localNumber: number;
  success: boolean;
  jobCalls: Array<{
    contractor: string;
    classification: string;
    duration: string;
    wage: string;
    location: string;
    numCalls: number;
  }>;
  city?: string;
  state?: string;
  jobBoardUrl?: string;
  jobCallsCount?: number;
}

/**
 * Create an in-app notification for a user
 */
export async function createInAppNotification(
  userIdOrObj: number | { userId: number; type?: string; title: string; message: string; data?: any; isRead?: boolean },
  title?: string,
  message?: string,
  type: string = "general",
  data?: any
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  // Support both object-style and positional args
  let values: any;
  if (typeof userIdOrObj === "object") {
    values = {
      userId: userIdOrObj.userId,
      type: userIdOrObj.type || "general",
      title: userIdOrObj.title,
      message: userIdOrObj.message,
      data: userIdOrObj.data || null,
      isRead: userIdOrObj.isRead ?? false,
    };
  } else {
    values = {
      userId: userIdOrObj,
      type,
      title: title!,
      message: message!,
      data: data || null,
      isRead: false,
    };
  }

  await db.insert(notifications).values(values);
}

/**
 * Get unread notifications for a user
 */
export async function getUnreadNotifications(userId: number): Promise<any[]> {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(notifications)
    .where(and(
      eq(notifications.userId, userId),
      eq(notifications.isRead, false)
    ))
    .orderBy(desc(notifications.createdAt))
    .limit(50);
}

/**
 * Get all notifications for a user (with pagination)
 */
export async function getUserNotifications(userId: number, limit = 50, offset = 0): Promise<any[]> {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .offset(offset);
}

/**
 * Get unread notification count for a user
 */
export async function getUnreadCount(userId: number): Promise<number> {
  const db = await getDb();
  if (!db) return 0;

  const data = await db.select({ id: notifications.id }).from(notifications)
    .where(and(
      eq(notifications.userId, userId),
      eq(notifications.isRead, false)
    ));

  return data.length;
}

/**
 * Mark a notification as read
 */
export async function markAsRead(notificationId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.id, notificationId));
}

/**
 * Mark all notifications as read for a user
 */
export async function markAllAsRead(userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.update(notifications)
    .set({ isRead: true })
    .where(and(
      eq(notifications.userId, userId),
      eq(notifications.isRead, false)
    ));
}

/**
 * MAIN NOTIFICATION FUNCTION
 * Called after each scheduled scrape (5 AM and 5 PM EST).
 * Sends In-App + Email + SMS notifications to all users watching locals with new job calls.
 */
export async function notifyNewJobCalls(scrapeResults: ScrapeResult[]): Promise<{ notificationsSent: number; emailsSent: number; smsSent: number }> {
  // Filter to only successful results with job calls
  const resultsWithCalls = scrapeResults.filter(r => r.success && r.jobCalls.length > 0);

  if (resultsWithCalls.length === 0) {
    return { notificationsSent: 0, emailsSent: 0, smsSent: 0 };
  }

  let notificationsSent = 0;
  let emailsSent = 0;
  let smsSent = 0;

  // OPT-OUT system: ALL users get ALL locals by default
  // Users can MUTE specific locals by adding a watch list entry with notifyJobCalls=false
  const userNotifications = new Map<number, ScrapeResult[]>();

  // Get all registered users from the database
  const db = await getDb();
  let allUsers: Array<{ id: number }> = [];
  if (db) {
    allUsers = await db.select({ id: users.id }).from(users);
  }

  // Get all muted locals (entries where notifyJobCalls = false)
  let mutedEntries: Array<{ userId: number; localNumber: number }> = [];
  if (db) {
    mutedEntries = await db.select({
      userId: userWatchList.userId,
      localNumber: userWatchList.localNumber,
    }).from(userWatchList)
      .where(eq(userWatchList.notifyJobCalls, false));
  }

  // Build a set of muted locals per user for fast lookup
  const userMutedLocals = new Map<number, Set<number>>();
  for (const entry of mutedEntries) {
    if (!userMutedLocals.has(entry.userId)) {
      userMutedLocals.set(entry.userId, new Set());
    }
    userMutedLocals.get(entry.userId)!.add(entry.localNumber);
  }

  // Every user gets results for all locals EXCEPT their muted ones
  for (const user of allUsers) {
    const mutedLocals = userMutedLocals.get(user.id);
    if (!mutedLocals || mutedLocals.size === 0) {
      // No mutes — get everything
      userNotifications.set(user.id, resultsWithCalls);
    } else {
      // Filter out muted locals
      const filteredResults = resultsWithCalls.filter(r => !mutedLocals.has(r.localNumber));
      if (filteredResults.length > 0) {
        userNotifications.set(user.id, filteredResults);
      }
    }
  }

  // Ensure admin (userId 1) is always included even if not in users table
  if (!userNotifications.has(1)) {
    userNotifications.set(1, resultsWithCalls);
  }

  // Process each user: in-app + email + SMS
  for (const [userId, results] of Array.from(userNotifications.entries())) {
    // 1. IN-APP NOTIFICATIONS
    for (const result of results) {
      const callCount = result.jobCalls.length;
      const title = `New Job Calls: Local ${result.localNumber}`;
      const message = `${callCount} new job call${callCount > 1 ? 's' : ''} posted at Local ${result.localNumber}. ` +
        result.jobCalls.slice(0, 3).map(c => `${c.contractor || 'Unknown'} - ${c.classification || 'General'}`).join(', ');

      await createInAppNotification(
        userId,
        title,
        message,
        "job_call",
        { localNumber: result.localNumber, jobCalls: result.jobCalls.slice(0, 5) }
      );
      notificationsSent++;
    }

    // 2. EMAIL NOTIFICATION (if user has email in profile)
    try {
      const profile = await getUserProfile(userId);
      if (profile?.email) {
        await sendJobCallEmailToUser(profile.email, profile.firstName || "Brother", results);
        emailsSent++;
      }
    } catch (err: any) {
      console.warn(`[Notifier] Email failed for user ${userId}:`, err.message);
    }

    // 3. PUSH NOTIFICATION (primary real-time channel)
    if (isWebPushConfigured()) {
      try {
        const totalCalls = results.reduce((sum, r) => sum + r.jobCalls.length, 0);
        const pushBody = results.map(r => `Local ${r.localNumber}: ${r.jobCalls.length} call${r.jobCalls.length > 1 ? "s" : ""}`).join(", ");
        await sendPushNotification(userId, {
          title: `⚡ ${totalCalls} New Job Call${totalCalls > 1 ? "s" : ""}`,
          body: pushBody,
          tag: "job-calls-" + Date.now(),
          url: "/jobs",
        });
      } catch (err: any) {
        console.warn(`[Notifier] Push failed for user ${userId}:`, err.message);
      }
    }

    // 3. SMS NOTIFICATION (via Twilio)
    if (isTwilioConfigured()) {
      try {
        const profile = await getUserProfile(userId);
        if (profile?.phone) {
          const smsResult = await sendJobCallsSms(
            profile.phone,
            results.map(r => ({
              localNumber: r.localNumber,
              city: r.city || "",
              state: r.state || "",
              callCount: r.jobCalls.length,
              jobBoardUrl: r.jobBoardUrl || "",
            }))
          );
          if (smsResult.success) smsSent++;
        }
      } catch (err: any) {
        console.warn(`[Notifier] SMS failed for user ${userId}:`, err.message);
      }
    }
  }

  console.log(`[Notifier] Scrape notifications complete: ${notificationsSent} in-app, ${emailsSent} emails, ${smsSent} SMS`);
  return { notificationsSent, emailsSent, smsSent };
}

/**
 * Send a beautifully formatted job call email to a specific user
 */
async function sendJobCallEmailToUser(toEmail: string, userName: string, results: ScrapeResult[]): Promise<void> {
  const totalCalls = results.reduce((sum, r) => sum + r.jobCalls.length, 0);
  const subject = `IBEW TRAMP GUIDE / SLlM AI — ⚡ ${totalCalls} New Call${totalCalls > 1 ? 's' : ''} at ${results.length} Local${results.length > 1 ? 's' : ''}`;

  let htmlBody = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
    <body style="margin: 0; padding: 0; background: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', monospace;">
      <div style="max-width: 600px; margin: 0 auto; padding: 24px;">
        <div style="border-bottom: 2px solid #fbbf24; padding-bottom: 16px; margin-bottom: 24px;">
          <h1 style="margin: 0; color: #fbbf24; font-size: 22px; font-family: monospace; letter-spacing: 1px;">⚡ JOB CALL ALERT</h1>
          <p style="margin: 8px 0 0; color: #666; font-size: 12px; font-family: monospace;">
            ${new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })} • ${new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "America/New_York" })} EST
          </p>
        </div>
        <p style="color: #ccc; font-size: 14px; margin-bottom: 20px;">
          Hey ${userName},<br><br>
          <strong style="color: #fbbf24;">${totalCalls} new job call${totalCalls > 1 ? 's' : ''}</strong> found at ${results.length} local${results.length > 1 ? 's' : ''} you're watching:
        </p>`;

  for (const result of results) {
    htmlBody += `
        <div style="background: #1a1a2e; border: 1px solid #333; border-left: 4px solid #fbbf24; padding: 16px; margin-bottom: 12px;">
          <h3 style="margin: 0 0 8px; color: #fbbf24; font-size: 16px; font-family: monospace;">Local ${result.localNumber} — ${result.city || ""}, ${result.state || ""}</h3>
          <p style="margin: 0 0 8px; color: #999; font-size: 12px;">${result.jobCalls.length} call${result.jobCalls.length > 1 ? 's' : ''} available</p>
          <ul style="list-style: none; padding: 0; margin: 0;">`;
    for (const call of result.jobCalls.slice(0, 5)) {
      htmlBody += `<li style="background: #2a2a4a; padding: 8px 12px; margin: 4px 0; border-radius: 4px;"><strong style="color: #e0e0e0;">${call.contractor || 'Unknown'}</strong>`;
      if (call.classification) htmlBody += ` <span style="color: #fbbf24;">— ${call.classification}</span>`;
      if (call.numCalls) htmlBody += ` <span style="color: #999;">(${call.numCalls} calls)</span>`;
      if (call.duration) htmlBody += `<br><small style="color: #888;">Schedule: ${call.duration}</small>`;
      if (call.wage) htmlBody += `<br><small style="color: #888;">Wage: ${call.wage}</small>`;
      htmlBody += `</li>`;
    }
    if (result.jobCalls.length > 5) htmlBody += `<li style="color: #888; padding: 4px 12px; font-size: 12px;">...and ${result.jobCalls.length - 5} more</li>`;
    htmlBody += `</ul>`;
    if (result.jobBoardUrl) htmlBody += `<a href="${result.jobBoardUrl}" style="display: inline-block; margin-top: 10px; color: #fbbf24; font-size: 12px; text-decoration: underline;">View Job Board →</a>`;
    htmlBody += `</div>`;
  }

  htmlBody += `
        <div style="text-align: center; margin: 24px 0;">
          <a href="https://ibewtrampguide.com/jobs" style="display: inline-block; background: #fbbf24; color: #000; padding: 12px 32px; font-size: 14px; font-weight: bold; text-decoration: none; text-transform: uppercase; letter-spacing: 1px; font-family: monospace;">VIEW ALL JOB CALLS →</a>
        </div>
        <div style="border-top: 1px solid #333; margin-top: 32px; padding-top: 16px;">
          <p style="color: #555; font-size: 11px; font-family: monospace; text-align: center;">
            IBEW TRAMP GUIDE • JOB CALL NOTIFICATIONS<br>
            Scraping twice daily: 5:00 AM & 5:00 PM EST<br>
            <a href="https://ibewtrampguide.com/dashboard" style="color: #fbbf24; text-decoration: none;">Manage your watch list</a>
          </p>
        </div>
      </div>
    </body>
    </html>`;

  await sendEmail({ to: toEmail, subject, html: htmlBody });
}

/**
 * Send email notification about new job calls to the owner
 */
export async function sendJobCallEmail(scrapeResults: ScrapeResult[]): Promise<void> {
  const resultsWithCalls = scrapeResults.filter(r => r.success && r.jobCalls.length > 0);
  if (resultsWithCalls.length === 0) return;

  const totalCalls = resultsWithCalls.reduce((sum, r) => sum + r.jobCalls.length, 0);
  const subject = `IBEW TRAMP GUIDE / SLlM AI — ${totalCalls} New Calls Across ${resultsWithCalls.length} Locals`;

  let htmlBody = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #1a1a2e; color: #e0e0e0; padding: 20px; border-radius: 8px;">`;
  htmlBody += `<h1 style="color: #ffd700; text-align: center;">⚡ IBEW Job Call Alert</h1>`;
  htmlBody += `<p style="text-align: center; color: #ccc;">${totalCalls} new calls found at ${new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })} EST</p>`;
  htmlBody += `<hr style="border-color: #333;">`;

  for (const result of resultsWithCalls) {
    htmlBody += `<h3 style="color: #ffd700;">Local ${result.localNumber} — ${result.jobCalls.length} Call${result.jobCalls.length > 1 ? 's' : ''}</h3>`;
    htmlBody += `<ul style="list-style: none; padding: 0;">`;
    for (const call of result.jobCalls.slice(0, 5)) {
      htmlBody += `<li style="background: #2a2a4a; padding: 8px 12px; margin: 4px 0; border-radius: 4px; border-left: 3px solid #ffd700;">`;
      htmlBody += `<strong>${call.contractor || 'Unknown'}</strong>`;
      if (call.classification) htmlBody += ` — ${call.classification}`;
      if (call.numCalls) htmlBody += ` (${call.numCalls} calls)`;
      if (call.duration) htmlBody += `<br><small style="color: #aaa;">Duration: ${call.duration}</small>`;
      if (call.wage) htmlBody += `<br><small style="color: #aaa;">Wage: ${call.wage}</small>`;
      htmlBody += `</li>`;
    }
    if (result.jobCalls.length > 5) {
      htmlBody += `<li style="color: #aaa; padding: 4px 12px;">...and ${result.jobCalls.length - 5} more</li>`;
    }
    htmlBody += `</ul>`;
  }

  htmlBody += `<hr style="border-color: #333;">`;
  htmlBody += `<p style="text-align: center; color: #888; font-size: 12px;">IBEW Tramp Guide — <a href="https://ibewtrampguide.com" style="color: #ffd700;">ibewtrampguide.com</a></p>`;
  htmlBody += `</div>`;

  try {
    await sendEmail({
      to: process.env.OWNER_EMAIL || "eli01gq@gmail.com",
      subject,
      html: htmlBody,
    });
    console.log(`[Notifier] Sent job call email: ${subject}`);
  } catch (err) {
    console.error("[Notifier] Failed to send job call email:", err);
  }
}

/**
 * Mark a notification as read (alias for routers.ts compatibility)
 */
export async function markNotificationRead(notificationId: number, userId: number): Promise<void> {
  await markAsRead(notificationId);
}

/**
 * Mark all notifications as read for a user (alias for routers.ts compatibility)
 */
export async function markAllNotificationsRead(userId: number): Promise<void> {
  await markAllAsRead(userId);
}
