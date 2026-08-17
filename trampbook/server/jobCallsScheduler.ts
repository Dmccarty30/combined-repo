/**
 * Job Calls Scheduler — Runs the batch scraper on a daily schedule.
 * 
 * Uses a simple interval-based approach that runs once at server startup
 * and then every 24 hours. The scrape runs at 6:00 AM EST daily.
 */

import { batchScrapeAllJobCalls } from "./jobCallsScraper";
import { getLocalsWithJobBoards, storeJobCalls, storeScrapeRecord } from "./jobCallsDb";
import { notifyNewJobCalls } from "./jobCallsNotifier";
import { sendResignReminders } from "./resignReminder";
import { uploadPayScalesToRAG } from "./payScaleScraper";
import { processNewJobCalls, processApprovedApplications } from "./jobCallAutomation";

let isRunning = false;
let lastRunAt: string | null = null;
let schedulerTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Run the batch scrape job
 */
export async function runDailyScrape(): Promise<{
  success: boolean;
  totalScraped: number;
  totalSuccess: number;
  totalJobCalls: number;
  error?: string;
}> {
  if (isRunning) {
    console.log("[JobCallsScheduler] Scrape already in progress, skipping");
    return { success: false, totalScraped: 0, totalSuccess: 0, totalJobCalls: 0, error: "Already running" };
  }

  isRunning = true;
  console.log("[JobCallsScheduler] Starting daily job calls scrape...");

  try {
    const locals = await getLocalsWithJobBoards();
    if (locals.length === 0) {
      console.log("[JobCallsScheduler] No locals with job board URLs found");
      return { success: true, totalScraped: 0, totalSuccess: 0, totalJobCalls: 0 };
    }

    const batchResult = await batchScrapeAllJobCalls(
      locals.map(l => ({ localNumber: l.localNumber, url: l.jobBoardUrl, city: l.city, state: l.state })),
      2000 // 2 second delay between requests
    );

    // Store results in database
    for (const result of batchResult.results) {
      try {
        await storeScrapeRecord(result);
        await storeJobCalls(result);
      } catch (err: any) {
        console.error(`[JobCallsScheduler] Failed to store results for Local #${result.localNumber}:`, err.message);
      }
    }

    lastRunAt = new Date().toISOString();
    console.log(`[JobCallsScheduler] Daily scrape complete: ${batchResult.totalSuccess}/${batchResult.totalScraped} successful, ${batchResult.totalJobCalls} job calls`);

    // Send notifications to users watching these locals
    try {
      // Build a lookup map for city/state from the locals data
      const localLookup = new Map(locals.map(l => [l.localNumber, { city: l.city, state: l.state, jobBoardUrl: l.jobBoardUrl }]));
      const notifResults = batchResult.results.map(r => {
        const localInfo = localLookup.get(r.localNumber);
        return {
          localNumber: r.localNumber,
          city: localInfo?.city || "",
          state: localInfo?.state || "",
          jobBoardUrl: localInfo?.jobBoardUrl || "",
          jobCallsCount: r.jobCalls.length,
          jobCalls: r.jobCalls.map(jc => ({
            contractor: jc.contractor || "",
            classification: jc.classification || "",
            duration: jc.duration || "",
            wage: jc.wage || "",
            location: jc.location || "",
            numCalls: jc.numCalls ?? 0,
          })),
          success: r.success,
        };
      });
      const { notificationsSent, emailsSent, smsSent } = await notifyNewJobCalls(notifResults);
      console.log(`[JobCallsScheduler] Notifications: ${notificationsSent} in-app, ${emailsSent} emails, ${smsSent} SMS`);

      // ===== JOB CALL AUTOMATION ENGINE =====
      try {
        const autoResult = await processNewJobCalls(notifResults);
        console.log(`[JobCallsScheduler] Auto-Apply: ${autoResult.matched} matched, ${autoResult.queued} queued, ${autoResult.autoApplied} auto-applied, ${autoResult.notified} notified`);
        // Process any previously approved applications
        const applied = await processApprovedApplications();
        if (applied > 0) console.log(`[JobCallsScheduler] Processed ${applied} pending approved applications`);
      } catch (autoErr: any) {
        console.warn(`[JobCallsScheduler] Auto-apply error (non-fatal):`, autoErr.message);
      }
    } catch (notifErr: any) {
      console.warn(`[JobCallsScheduler] Notification error (non-fatal):`, notifErr.message);
    }

    return {
      success: true,
      totalScraped: batchResult.totalScraped,
      totalSuccess: batchResult.totalSuccess,
      totalJobCalls: batchResult.totalJobCalls,
    };
  } catch (error: any) {
    console.error("[JobCallsScheduler] Daily scrape failed:", error.message);
    return { success: false, totalScraped: 0, totalSuccess: 0, totalJobCalls: 0, error: error.message };
  } finally {
    isRunning = false;
  }
}

/**
 * Scrape times: 5:00 AM EST and 5:00 PM EST (twice daily)
 */
const SCRAPE_HOURS_EST = [5, 17]; // 5 AM and 5 PM EST

/**
 * Calculate milliseconds until the next scrape time (5 AM or 5 PM EST)
 */
function msUntilNextScrape(): { ms: number; hour: number } {
  const now = new Date();
  // EST is UTC-5
  const estOffset = -5 * 60 * 60 * 1000;
  const nowEST = new Date(now.getTime() + estOffset);
  
  let closestMs = Infinity;
  let closestHour = 6;
  
  for (const hour of SCRAPE_HOURS_EST) {
    const target = new Date(nowEST);
    target.setHours(hour, 0, 0, 0);
    
    // If this time already passed today, try tomorrow
    if (nowEST >= target) {
      target.setDate(target.getDate() + 1);
    }
    
    const ms = target.getTime() - nowEST.getTime();
    if (ms < closestMs) {
      closestMs = ms;
      closestHour = hour;
    }
  }
  
  return { ms: closestMs, hour: closestHour };
}

/**
 * Schedule the next scrape run and keep rescheduling after each run
 */
function scheduleNextScrape(): void {
  const { ms, hour } = msUntilNextScrape();
  const hoursUntilRun = (ms / (1000 * 60 * 60)).toFixed(1);
  const amPm = hour < 12 ? "AM" : "PM";
  const displayHour = hour > 12 ? hour - 12 : hour;
  
  console.log(`[JobCallsScheduler] Next scrape in ${hoursUntilRun} hours (${displayHour}:00 ${amPm} EST)`);
  
  schedulerTimer = setTimeout(async () => {
    await runDailyScrape();
    // Update pay scale data in RAG
    try {
      const payOk = await uploadPayScalesToRAG();
      if (payOk) console.log(`[JobCallsScheduler] Pay scale data refreshed in RAG`);
    } catch (err: any) {
      console.warn(`[JobCallsScheduler] Pay scale scraper error (non-fatal):`, err.message);
    }
    // Check if resign reminders need to be sent (9th and 15th of month)
    try {
      const { sent } = await sendResignReminders();
      if (sent > 0) console.log(`[JobCallsScheduler] Sent ${sent} resign reminders`);
    } catch (err: any) {
      console.warn(`[JobCallsScheduler] Resign reminder error (non-fatal):`, err.message);
    }
    // After running, schedule the next one
    scheduleNextScrape();
  }, ms);
}

/**
 * Start the twice-daily scheduler (5 AM and 5 PM EST)
 */
export function startDailyScheduler(): void {
  console.log(`[JobCallsScheduler] Starting twice-daily scheduler (5:00 AM & 5:00 PM EST)`);
  scheduleNextScrape();
}

/**
 * Stop the scheduler
 */
export function stopDailyScheduler(): void {
  if (schedulerTimer) {
    clearTimeout(schedulerTimer);
    schedulerTimer = null;
  }
}

/**
 * Get scheduler status
 */
export function getSchedulerStatus(): {
  isRunning: boolean;
  lastRunAt: string | null;
} {
  return { isRunning, lastRunAt };
}
