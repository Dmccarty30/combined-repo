/**
 * Storm Monitor — 24/7 monitoring of storm roster URLs for changes.
 * 
 * Checks each storm roster URL periodically (every 30 minutes) for:
 * - New content / page changes (hash comparison)
 * - New storm rosters added to the JSON data
 * - Company page availability changes
 * 
 * When changes are detected, triggers notifications via:
 * - SMS (Twilio)
 * - Email (separate storm template)
 * - In-app notifications (Supabase)
 */

import { sendSms, isTwilioConfigured } from "./twilioSms";
import { sendStormAlertEmail, isEmailConfigured, type StormAlertEmailData } from "./emailService";
import { sendPushNotification, isWebPushConfigured } from "./webPush";
import { createInAppNotification } from "./jobCallsNotifier";
import { createHash } from "crypto";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

// ─── Types ───────────────────────────────────────────────────────────────────

interface StormEntry {
  company: string;
  linkText: string;
  signupUrl: string;
}

interface CompanyContact {
  company: string;
  contactInfo: string;
  contactUrl: string;
}

interface StormData {
  stormRoster: StormEntry[];
  companyContacts: CompanyContact[];
}

interface MonitoredPage {
  url: string;
  company: string;
  lastHash: string | null;
  lastChecked: Date | null;
  lastStatus: "ok" | "error" | "changed" | "new";
  errorCount: number;
}

interface StormChangeEvent {
  company: string;
  type: "new_roster" | "page_updated" | "page_restored";
  signupUrl?: string;
  contactInfo?: string;
  phone?: string;
  details?: string;
  detectedAt: Date;
}

// ─── State ───────────────────────────────────────────────────────────────────

import { getDb } from "./db";
import { userProfiles } from "../drizzle/schema";

let monitoredPages: Map<string, MonitoredPage> = new Map();
let monitorTimer: ReturnType<typeof setInterval> | null = null;
let isMonitoring = false;
let lastFullCheck: Date | null = null;
let changeLog: StormChangeEvent[] = [];

const CHECK_INTERVAL_MS = 30 * 60 * 1000;
// Check interval: 30 minutes

// ─── Core Monitoring Logic ───────────────────────────────────────────────────

/**
 * Hash page content for change detection
 */
function hashContent(content: string): string {
  return createHash("md5").update(content).digest("hex");
}

/**
 * Fetch a URL and return its text content (with timeout)
 */
async function fetchPageContent(url: string): Promise<{ content: string; status: number } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000); // 15s timeout

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; IBEWStormMonitor/1.0)",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });

    clearTimeout(timeout);

    const content = await response.text();
    return { content, status: response.status };
  } catch (err: any) {
    console.warn(`[StormMonitor] Failed to fetch ${url}: ${err.message}`);
    return null;
  }
}

/**
 * Check a single storm roster page for changes
 */
async function checkPage(page: MonitoredPage): Promise<StormChangeEvent | null> {
  const result = await fetchPageContent(page.url);
  page.lastChecked = new Date();

  if (!result) {
    page.errorCount++;
    page.lastStatus = "error";
    return null;
  }

  // Strip volatile content (timestamps, session tokens, etc.) before hashing
  const cleanContent = result.content
    .replace(/\b\d{10,13}\b/g, "") // Unix timestamps
    .replace(/csrf[_-]?token[^"']*["'][^"']*["']/gi, "") // CSRF tokens
    .replace(/nonce[^"']*["'][^"']*["']/gi, "") // Nonces
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "") // Scripts
    .trim();

  const newHash = hashContent(cleanContent);

  if (page.lastHash === null) {
    // First check — establish baseline
    page.lastHash = newHash;
    page.lastStatus = "ok";
    page.errorCount = 0;
    return null;
  }

  if (newHash !== page.lastHash) {
    // Content changed!
    const oldHash = page.lastHash;
    page.lastHash = newHash;
    page.lastStatus = "changed";
    page.errorCount = 0;

    const event: StormChangeEvent = {
      company: page.company,
      type: "page_updated",
      signupUrl: page.url,
      details: `Storm roster page content changed (hash: ${oldHash.slice(0, 8)} → ${newHash.slice(0, 8)})`,
      detectedAt: new Date(),
    };

    changeLog.push(event);
    return event;
  }

  // No change
  page.lastStatus = "ok";
  page.errorCount = 0;
  return null;
}

/**
 * Run a full monitoring cycle — check all pages
 */
async function runMonitorCycle(): Promise<StormChangeEvent[]> {
  if (isMonitoring) {
    console.log("[StormMonitor] Cycle already in progress, skipping");
    return [];
  }

  isMonitoring = true;
  const changes: StormChangeEvent[] = [];
  console.log(`[StormMonitor] Starting check cycle (${monitoredPages.size} pages)...`);

  const pages = Array.from(monitoredPages.values());

  // Check pages with 2-second delay between each to avoid rate limiting
  for (const page of pages) {
    try {
      const change = await checkPage(page);
      if (change) {
        changes.push(change);
      }
    } catch (err: any) {
      console.error(`[StormMonitor] Error checking ${page.company}: ${err.message}`);
    }
    // 2 second delay between requests
    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  lastFullCheck = new Date();
  isMonitoring = false;

  if (changes.length > 0) {
    console.log(`[StormMonitor] ${changes.length} change(s) detected!`);
    await notifyStormChanges(changes);
  } else {
    console.log(`[StormMonitor] No changes detected. Next check in 30 minutes.`);
  }

  return changes;
}

// ─── Notification Dispatch ───────────────────────────────────────────────────

/**
 * Get all users who should receive storm notifications
 */
async function getStormNotificationRecipients(): Promise<Array<{
  userId: number;
  email: string | null;
  phone: string | null;
  firstName: string | null;
}>> {
  try {
    // Get all users with profiles using Drizzle/TiDB
    const db = await getDb();
    if (!db) return [];
    const profiles = await db.select({
      userId: userProfiles.userId,
      email: userProfiles.email,
      phone: userProfiles.phone,
      firstName: userProfiles.firstName,
    }).from(userProfiles);
    return profiles.map(p => ({ userId: p.userId, email: p.email || null, phone: p.phone || null, firstName: p.firstName || null }));
  } catch (err: any) {
    console.error("[StormMonitor] Failed to get recipients:", err.message);
    return [];
  }
}

/**
 * Send storm change notifications to all users via SMS + Email + In-App
 */
async function notifyStormChanges(changes: StormChangeEvent[]): Promise<void> {
  const recipients = await getStormNotificationRecipients();
  const twilioReady = isTwilioConfigured();
  const emailReady = isEmailConfigured();

  let smsSent = 0;
  let emailsSent = 0;
  let inAppSent = 0;

  for (const recipient of recipients) {
    // 1. In-app notification
    try {
      await createInAppNotification({
        userId: recipient.userId,
        type: "storm_alert",
        title: `🌩️ Storm Alert: ${changes.length} Roster Update${changes.length > 1 ? "s" : ""}`,
        message: changes.map(c => `${c.company}: ${c.details || c.type}`).join("\n"),
        data: {
          changes: changes.map(c => ({
            company: c.company,
            type: c.type,
            signupUrl: c.signupUrl,
            detectedAt: c.detectedAt.toISOString(),
          })),
        },
        isRead: false,
      });
      inAppSent++;
    } catch (err: any) {
      console.error(`[StormMonitor] In-app notification failed for user ${recipient.userId}:`, err.message);
    }

    // 2. SMS notification (via email-to-SMS gateway)
    if (twilioReady && recipient.phone) {
      try {
        let smsBody = `STORM ALERT: ${changes.length} roster update${changes.length > 1 ? "s" : ""}\n`;
        for (const change of changes.slice(0, 3)) {
          smsBody += `${change.company}\n`;
        }
        if (changes.length > 3) {
          smsBody += `+${changes.length - 3} more\n`;
        }
        smsBody += `ibewtrampguide.com/storm-roster`;

        const result = await sendSms(recipient.phone, smsBody);
        if (result.success) smsSent++;
      } catch (err: any) {
        console.error(`[StormMonitor] SMS failed for user ${recipient.userId}:`, err.message);
      }
    }

    // PUSH NOTIFICATION (primary real-time channel)
    if (isWebPushConfigured()) {
      try {
        const pushBody = changes.map(c => `${c.company}: ${c.type === "new_roster" ? "NEW" : "Updated"}`).join(", ");
        await sendPushNotification(recipient.userId, {
          title: `🌩️ Storm Alert: ${changes.length} Update${changes.length > 1 ? "s" : ""}`,
          body: pushBody,
          tag: "storm-alert-" + Date.now(),
          url: "/storm-roster",
        });
      } catch (err: any) {
        console.warn(`[StormMonitor] Push failed for user ${recipient.userId}:`, err.message);
      }
    }

    // 3. Email notification
    if (emailReady && recipient.email) {
      try {
        const emailData: StormAlertEmailData[] = changes.map(c => ({
          company: c.company,
          status: c.type === "new_roster" ? "new" : "updated",
          signupUrl: c.signupUrl,
          contactInfo: c.contactInfo,
          phone: c.phone,
          lastChecked: c.detectedAt.toLocaleString("en-US", { timeZone: "America/New_York" }),
          changes: c.details,
        }));

        const result = await sendStormAlertEmail(
          recipient.email,
          recipient.firstName || "Brother",
          emailData
        );
        if (result.success) emailsSent++;
      } catch (err: any) {
        console.error(`[StormMonitor] Email failed for user ${recipient.userId}:`, err.message);
      }
    }
  }

  console.log(`[StormMonitor] Notifications sent — In-app: ${inAppSent}, SMS: ${smsSent}, Email: ${emailsSent}`);
}

// ─── Storm Data Management ───────────────────────────────────────────────────

/**
 * Load storm data from the JSON file and initialize monitoring
 */
export function loadStormData(stormData: StormData): void {
  // Add all storm roster URLs to monitoring
  for (const entry of stormData.stormRoster) {
    if (entry.signupUrl) {
      const key = entry.signupUrl;
      if (!monitoredPages.has(key)) {
        monitoredPages.set(key, {
          url: entry.signupUrl,
          company: entry.company,
          lastHash: null,
          lastChecked: null,
          lastStatus: "new",
          errorCount: 0,
        });
      }
    }
  }

  // Add company contact URLs too
  for (const entry of stormData.companyContacts) {
    if (entry.contactUrl) {
      const key = entry.contactUrl;
      if (!monitoredPages.has(key)) {
        monitoredPages.set(key, {
          url: entry.contactUrl,
          company: entry.company,
          lastHash: null,
          lastChecked: null,
          lastStatus: "new",
          errorCount: 0,
        });
      }
    }
  }

  console.log(`[StormMonitor] Loaded ${monitoredPages.size} URLs to monitor`);
}

/**
 * Add a new storm roster URL to monitor
 */
export function addStormUrl(company: string, url: string): void {
  if (!monitoredPages.has(url)) {
    monitoredPages.set(url, {
      url,
      company,
      lastHash: null,
      lastChecked: null,
      lastStatus: "new",
      errorCount: 0,
    });
    console.log(`[StormMonitor] Added new URL to monitor: ${company} (${url})`);
  }
}

/**
 * Remove a storm roster URL from monitoring
 */
export function removeStormUrl(url: string): void {
  monitoredPages.delete(url);
}

// ─── Scheduler ───────────────────────────────────────────────────────────────

/**
 * Start the 24/7 storm monitoring scheduler (checks every 30 minutes)
 */
export function startStormMonitor(): void {
  console.log(`[StormMonitor] Starting 24/7 storm monitoring (every 30 minutes)`);

  // Load storm data from the JSON file
  try {
    const dataPath = join(process.cwd(), "dist", "public", "storm_data.json");
    
    // Try dist first, then client/public
    let stormDataRaw: string;
    if (existsSync(dataPath)) {
      stormDataRaw = readFileSync(dataPath, "utf-8");
    } else {
      const altPath = join(process.cwd(), "client", "public", "storm_data.json");
      stormDataRaw = readFileSync(altPath, "utf-8");
    }
    
    const stormData: StormData = JSON.parse(stormDataRaw);
    loadStormData(stormData);
  } catch (err: any) {
    console.error("[StormMonitor] Failed to load storm_data.json:", err.message);
  }

  // Run initial baseline check after 1 minute (let server fully start)
  setTimeout(() => {
    runMonitorCycle().catch(err => {
      console.error("[StormMonitor] Initial cycle error:", err.message);
    });
  }, 60 * 1000);

  // Then check every 30 minutes
  monitorTimer = setInterval(() => {
    runMonitorCycle().catch(err => {
      console.error("[StormMonitor] Cycle error:", err.message);
    });
  }, CHECK_INTERVAL_MS);
}

/**
 * Stop the storm monitor
 */
export function stopStormMonitor(): void {
  if (monitorTimer) {
    clearInterval(monitorTimer);
    monitorTimer = null;
  }
  console.log("[StormMonitor] Storm monitoring stopped");
}

/**
 * Get current monitoring status
 */
export function getStormMonitorStatus(): {
  isActive: boolean;
  totalPages: number;
  lastFullCheck: string | null;
  pagesChecked: number;
  pagesWithErrors: number;
  recentChanges: StormChangeEvent[];
  pages: Array<{
    company: string;
    url: string;
    lastStatus: string;
    lastChecked: string | null;
    errorCount: number;
  }>;
} {
  const pages = Array.from(monitoredPages.values());
  return {
    isActive: monitorTimer !== null,
    totalPages: pages.length,
    lastFullCheck: lastFullCheck?.toISOString() || null,
    pagesChecked: pages.filter(p => p.lastChecked !== null).length,
    pagesWithErrors: pages.filter(p => p.lastStatus === "error").length,
    recentChanges: changeLog.slice(-20),
    pages: pages.map(p => ({
      company: p.company,
      url: p.url,
      lastStatus: p.lastStatus,
      lastChecked: p.lastChecked?.toISOString() || null,
      errorCount: p.errorCount,
    })),
  };
}

/**
 * Force an immediate check cycle (for manual trigger)
 */
export async function forceStormCheck(): Promise<StormChangeEvent[]> {
  return runMonitorCycle();
}

/**
 * Send a storm SMS notification for a specific company
 */
export async function sendStormSms(
  phoneNumber: string,
  storms: Array<{ company: string; signupUrl?: string; contactInfo?: string }>
): Promise<{ success: boolean; error?: string }> {
  let body = `STORM ALERT\n`;
  
  for (const storm of storms.slice(0, 3)) {
    body += `${storm.company}\n`;
  }

  if (storms.length > 3) {
    body += `+${storms.length - 3} more\n`;
  }

  body += `ibewtrampguide.com/storm-roster`;

  return sendSms(phoneNumber, body);
}
