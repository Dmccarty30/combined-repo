/**
 * Job Call Automation Engine
 * 
 * Runs after each scrape cycle to:
 * 1. Match new job calls against user preferences
 * 2. Score matches (0-100)
 * 3. Queue high-scoring matches for auto-apply (if enabled)
 * 4. Send priority notifications for top matches
 * 5. Apply to calls (email/form) when user approves or auto-apply is on
 *
 * All runs on the cloud server 24/7 using Ollama/MiniMax for AI scoring
 * and existing Twilio/Gmail for notifications.
 */

import { getDb } from "./db";
import { jobCallPreferences, jobCallApplications, userProfiles, locals, userWatchList } from "../drizzle/schema";
import { eq, and, inArray, desc } from "drizzle-orm";
import { sendEmail } from "./emailService";
import { sendSms, isTwilioConfigured } from "./twilioSms";
import { createInAppNotification } from "./jobCallsNotifier";

// ============================================================================
// Types
// ============================================================================

export interface MatchedCall {
  jobPostingId?: number;
  localNumber: number;
  contractor: string;
  classification: string;
  wage: string;
  schedule: string;
  location: string;
  numCalls: number | null;
  jobBoardUrl: string;
  matchScore: number;
  matchReasons: string[];
}

export interface UserPreferences {
  id: number;
  userId: number;
  classifications: string[];
  minWage: number | null;
  preferredWage: number | null;
  preferredSchedules: string[];
  excludeSchedules: string[];
  preferredStates: string[];
  excludeStates: string[];
  preferredContractors: string[];
  excludeContractors: string[];
  requiresCdl: boolean;
  autoApplyEnabled: boolean;
  autoApplyMinWage: number | null;
  autoApplyClassifications: string[];
  autoApplyLocals: number[];
  requiresApproval: boolean;
  priorityOnly: boolean;
  instantNotify: boolean;
}

// ============================================================================
// Preference Parsing
// ============================================================================

function parseCommaSeparated(val: string | null | undefined): string[] {
  if (!val) return [];
  return val.split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
}

function parseNumberArray(val: string | null | undefined): number[] {
  if (!val) return [];
  try {
    const parsed = JSON.parse(val);
    if (Array.isArray(parsed)) return parsed.map(Number).filter(n => !isNaN(n));
  } catch {}
  return val.split(",").map(s => parseInt(s.trim())).filter(n => !isNaN(n));
}

function parseWageNumber(wage: string | null | undefined): number | null {
  if (!wage) return null;
  // Extract numeric value from strings like "$58.15/hr", "Scale Pay", "61.46", "$150"
  const match = wage.replace(/[,$]/g, "").match(/(\d+\.?\d*)/);
  if (match) return parseFloat(match[1]);
  return null;
}

export async function getUserPreferences(userId: number): Promise<UserPreferences | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(jobCallPreferences)
    .where(and(eq(jobCallPreferences.userId, userId), eq(jobCallPreferences.isActive, true)))
    .limit(1);
  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    id: row.id,
    userId: row.userId,
    classifications: parseCommaSeparated(row.classifications),
    minWage: row.minWage,
    preferredWage: row.preferredWage,
    preferredSchedules: parseCommaSeparated(row.preferredSchedules),
    excludeSchedules: parseCommaSeparated(row.excludeSchedules),
    preferredStates: parseCommaSeparated(row.preferredStates),
    excludeStates: parseCommaSeparated(row.excludeStates),
    preferredContractors: parseCommaSeparated(row.preferredContractors),
    excludeContractors: parseCommaSeparated(row.excludeContractors),
    requiresCdl: row.requiresCdl ?? false,
    autoApplyEnabled: row.autoApplyEnabled,
    autoApplyMinWage: row.autoApplyMinWage,
    autoApplyClassifications: parseCommaSeparated(row.autoApplyClassifications),
    autoApplyLocals: parseNumberArray(row.autoApplyLocals),
    requiresApproval: row.requiresApproval,
    priorityOnly: row.priorityOnly ?? false,
    instantNotify: row.instantNotify ?? true,
  };
}

// ============================================================================
// Match Scoring Engine
// ============================================================================

/**
 * Score a job call against user preferences (0-100).
 * Higher = better match. Returns score + reasons.
 */
export function scoreJobCall(
  call: { contractor: string; classification: string; wage: string; duration: string; location: string; numCalls: number | null },
  prefs: UserPreferences,
  localState: string
): { score: number; reasons: string[] } {
  let score = 50; // Base score for being on a watched local
  const reasons: string[] = [];
  const callClassification = (call.classification || "").toLowerCase();
  const callContractor = (call.contractor || "").toLowerCase();
  const callWage = parseWageNumber(call.wage);
  const callSchedule = (call.duration || "").toLowerCase();
  const state = (localState || "").toLowerCase();

  // --- Classification Match (+20 or -30 for exclusion) ---
  if (prefs.classifications.length > 0) {
    const matches = prefs.classifications.some(c => 
      callClassification.includes(c) || c.includes(callClassification)
    );
    if (matches) {
      score += 20;
      reasons.push(`Classification match: ${call.classification}`);
    } else {
      score -= 15;
    }
  }

  // --- Wage Scoring (+15 to +25 for good wage, -20 for below min) ---
  if (callWage !== null) {
    if (prefs.minWage && callWage < prefs.minWage) {
      score -= 20;
      reasons.push(`Below min wage ($${callWage} < $${prefs.minWage})`);
    } else if (prefs.preferredWage && callWage >= prefs.preferredWage) {
      score += 25;
      reasons.push(`Preferred wage: $${callWage}/hr`);
    } else if (prefs.minWage && callWage >= prefs.minWage) {
      score += 15;
      reasons.push(`Above min wage: $${callWage}/hr`);
    }
  } else if (call.wage && call.wage.toLowerCase().includes("scale")) {
    score += 10;
    reasons.push("Scale pay (union rate)");
  }

  // --- Schedule Scoring (+10 preferred, -15 excluded) ---
  if (prefs.excludeSchedules.length > 0) {
    const excluded = prefs.excludeSchedules.some(s => callSchedule.includes(s));
    if (excluded) {
      score -= 15;
      reasons.push(`Excluded schedule: ${call.duration}`);
    }
  }
  if (prefs.preferredSchedules.length > 0) {
    const preferred = prefs.preferredSchedules.some(s => callSchedule.includes(s));
    if (preferred) {
      score += 10;
      reasons.push(`Preferred schedule: ${call.duration}`);
    }
  }

  // --- State/Location Scoring (+10 preferred, -25 excluded) ---
  if (prefs.excludeStates.length > 0 && state) {
    const excluded = prefs.excludeStates.some(s => state.includes(s));
    if (excluded) {
      score -= 25;
      reasons.push(`Excluded state: ${localState}`);
    }
  }
  if (prefs.preferredStates.length > 0 && state) {
    const preferred = prefs.preferredStates.some(s => state.includes(s));
    if (preferred) {
      score += 10;
      reasons.push(`Preferred state: ${localState}`);
    }
  }

  // --- Contractor Scoring (+15 preferred, -30 excluded) ---
  if (prefs.excludeContractors.length > 0) {
    const excluded = prefs.excludeContractors.some(c => callContractor.includes(c));
    if (excluded) {
      score -= 30;
      reasons.push(`Excluded contractor: ${call.contractor}`);
    }
  }
  if (prefs.preferredContractors.length > 0) {
    const preferred = prefs.preferredContractors.some(c => callContractor.includes(c));
    if (preferred) {
      score += 15;
      reasons.push(`Preferred contractor: ${call.contractor}`);
    }
  }

  // --- Multiple positions available (+5) ---
  if (call.numCalls && call.numCalls > 1) {
    score += 5;
    reasons.push(`${call.numCalls} positions available`);
  }

  // Clamp to 0-100
  score = Math.max(0, Math.min(100, score));
  return { score, reasons };
}

// ============================================================================
// Auto-Apply Decision
// ============================================================================

function shouldAutoApply(
  matchScore: number,
  call: { classification: string; wage: string; localNumber: number },
  prefs: UserPreferences
): boolean {
  if (!prefs.autoApplyEnabled) return false;
  
  // Check minimum wage for auto-apply
  if (prefs.autoApplyMinWage) {
    const callWage = parseWageNumber(call.wage);
    if (callWage !== null && callWage < prefs.autoApplyMinWage) return false;
  }

  // Check classification filter for auto-apply
  if (prefs.autoApplyClassifications.length > 0) {
    const callClass = (call.classification || "").toLowerCase();
    const matches = prefs.autoApplyClassifications.some(c => 
      callClass.includes(c) || c.includes(callClass)
    );
    if (!matches) return false;
  }

  // Check local filter for auto-apply
  if (prefs.autoApplyLocals.length > 0) {
    if (!prefs.autoApplyLocals.includes(call.localNumber)) return false;
  }

  // Must score at least 60 to auto-apply
  if (matchScore < 60) return false;

  return true;
}

// ============================================================================
// Core Automation: Process New Job Calls
// ============================================================================

export interface ProcessResult {
  matched: number;
  queued: number;
  autoApplied: number;
  notified: number;
}

/**
 * Process new job calls after a scrape cycle.
 * Called by the scheduler after each 5AM/5PM scrape.
 */
export async function processNewJobCalls(
  scrapeResults: Array<{
    localNumber: number;
    city: string;
    state: string;
    jobBoardUrl: string;
    jobCalls: Array<{
      contractor: string;
      classification: string;
      duration: string;
      wage: string;
      location: string;
      numCalls: number | null;
    }>;
  }>
): Promise<ProcessResult> {
  const db = await getDb();
  if (!db) return { matched: 0, queued: 0, autoApplied: 0, notified: 0 };

  let totalMatched = 0;
  let totalQueued = 0;
  let totalAutoApplied = 0;
  let totalNotified = 0;

  // Get all users who have preferences set
  const allPrefs = await db.select().from(jobCallPreferences)
    .where(eq(jobCallPreferences.isActive, true));

  if (allPrefs.length === 0) {
    console.log("[AutoApply] No users have preferences configured. Skipping.");
    return { matched: 0, queued: 0, autoApplied: 0, notified: 0 };
  }

  for (const prefRow of allPrefs) {
    const prefs = await getUserPreferences(prefRow.userId);
    if (!prefs) continue;

    // ALL locals are watched by default for every user — no filtering by watch list
    for (const result of scrapeResults) {

      for (const call of result.jobCalls) {
        const { score, reasons } = scoreJobCall(
          call,
          prefs,
          result.state
        );

        // Skip low-scoring matches entirely
        if (score < 30) continue;

        // If priorityOnly, skip anything below 70
        if (prefs.priorityOnly && score < 70) continue;

        totalMatched++;

        // Determine status
        const autoApply = shouldAutoApply(score, {
          classification: call.classification,
          wage: call.wage,
          localNumber: result.localNumber,
        }, prefs);

        let status: string;
        if (autoApply && !prefs.requiresApproval) {
          status = "approved"; // Will be applied immediately
          totalAutoApplied++;
        } else if (autoApply && prefs.requiresApproval) {
          status = "queued"; // Waiting for user approval
          totalQueued++;
        } else {
          status = "matched"; // Just a match notification
        }

        // Store the application record
        await db.insert(jobCallApplications).values({
          userId: prefRow.userId,
          localNumber: result.localNumber,
          contractor: call.contractor || "Unknown",
          classification: call.classification || "General",
          wage: call.wage || "",
          schedule: call.duration || "",
          location: call.location || "",
          numCalls: call.numCalls,
          jobBoardUrl: result.jobBoardUrl || "",
          status,
          matchScore: score,
          matchReasons: JSON.stringify(reasons),
          queuedAt: status === "queued" ? new Date() : null,
          approvedAt: status === "approved" ? new Date() : null,
        });

        // Send priority notification for high-scoring matches
        if (score >= 70 && prefs.instantNotify) {
          await createInAppNotification(
            prefRow.userId,
            `🎯 High Match: ${call.contractor} — ${call.classification}`,
            `Score: ${score}/100 at Local ${result.localNumber}. ${call.wage ? `Wage: ${call.wage}. ` : ""}${reasons.slice(0, 3).join(", ")}`,
            "job_match",
            { localNumber: result.localNumber, score, contractor: call.contractor, classification: call.classification, wage: call.wage }
          );
          totalNotified++;
        }

        // If auto-approved (no approval needed), apply immediately
        if (status === "approved") {
          // Queue for application (will be processed by applyToCall)
          console.log(`[AutoApply] Auto-applying: ${call.contractor} at Local ${result.localNumber} (score: ${score})`);
          // The actual application happens in a separate step to avoid blocking the scrape
        }
      }
    }
  }

  console.log(`[AutoApply] Processed: ${totalMatched} matched, ${totalQueued} queued, ${totalAutoApplied} auto-applied, ${totalNotified} notified`);
  return { matched: totalMatched, queued: totalQueued, autoApplied: totalAutoApplied, notified: totalNotified };
}

// ============================================================================
// Apply to a Job Call (Email or Form)
// ============================================================================

export async function applyToCall(applicationId: number): Promise<{ success: boolean; message: string }> {
  const db = await getDb();
  if (!db) return { success: false, message: "Database unavailable" };

  const [app] = await db.select().from(jobCallApplications)
    .where(eq(jobCallApplications.id, applicationId))
    .limit(1);
  
  if (!app) return { success: false, message: "Application not found" };
  if (app.status !== "approved" && app.status !== "queued") {
    return { success: false, message: `Cannot apply — status is ${app.status}` };
  }

  // Get user profile
  const [profile] = await db.select().from(userProfiles)
    .where(eq(userProfiles.userId, app.userId))
    .limit(1);
  if (!profile) return { success: false, message: "User profile not found" };

  // Get local info
  const [local] = await db.select().from(locals)
    .where(eq(locals.localNumber, app.localNumber))
    .limit(1);
  if (!local) return { success: false, message: "Local not found" };

  const memberName = [profile.firstName, profile.lastName].filter(Boolean).join(" ") || "Member";

  // Determine apply method
  if (local.email) {
    // Send email to the hall
    const subject = `IBEW TRAMP GUIDE / SLlM AI — Book 2 Job Call Interest — ${memberName} — ${app.classification || "Journeyman Lineman"}`;
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px;">
        <p>To whom it may concern,</p>
        <p>I am writing to express my interest in the following job call posted at Local ${app.localNumber}:</p>
        <ul>
          <li><strong>Contractor:</strong> ${app.contractor || "As posted"}</li>
          <li><strong>Classification:</strong> ${app.classification || "Journeyman Lineman"}</li>
          ${app.wage ? `<li><strong>Wage:</strong> ${app.wage}</li>` : ""}
          ${app.schedule ? `<li><strong>Schedule:</strong> ${app.schedule}</li>` : ""}
        </ul>
        <p><strong>My Information:</strong></p>
        <ul>
          <li><strong>Name:</strong> ${memberName}</li>
          <li><strong>Home Local:</strong> ${profile.homeLocal || "N/A"}</li>
          <li><strong>Card Number:</strong> ${profile.cardNumber || "N/A"}</li>
          <li><strong>Classification:</strong> ${profile.classification || "Journeyman Lineman"}</li>
          <li><strong>Phone:</strong> ${profile.phone || "N/A"}</li>
          <li><strong>Email:</strong> ${profile.email || "N/A"}</li>
          ${profile.cdlClass && profile.cdlClass !== "None" ? `<li><strong>CDL:</strong> Class ${profile.cdlClass}</li>` : ""}
        </ul>
        <p>I am currently signed on Book 2 and available for dispatch. Please let me know if any additional information is needed.</p>
        <p>Fraternally,<br>${memberName}<br>IBEW Local ${profile.homeLocal || "222"}</p>
      </div>
    `;

    try {
      await sendEmail({ to: local.email, subject, html });
      // Update application status
      await db.update(jobCallApplications)
        .set({ 
          status: "applied", 
          appliedAt: new Date(), 
          applyMethod: "email",
          emailSentTo: local.email,
        })
        .where(eq(jobCallApplications.id, applicationId));
      
      console.log(`[AutoApply] Applied via email to ${local.email} for Local ${app.localNumber}`);
      return { success: true, message: `Application email sent to ${local.email}` };
    } catch (err: any) {
      return { success: false, message: `Email failed: ${err.message}` };
    }
  } else if (local.signBook2Url) {
    // Mark as applied with form URL — user needs to complete the form
    await db.update(jobCallApplications)
      .set({
        status: "applied",
        appliedAt: new Date(),
        applyMethod: "online_form",
        formSubmittedUrl: local.signBook2Url,
      })
      .where(eq(jobCallApplications.id, applicationId));
    return { success: true, message: `Form URL ready: ${local.signBook2Url}` };
  } else {
    // No email or form — mark as needing phone/in-person
    await db.update(jobCallApplications)
      .set({
        status: "applied",
        appliedAt: new Date(),
        applyMethod: "phone",
        notes: `Call the hall: ${local.phone || "Check local website"}`,
      })
      .where(eq(jobCallApplications.id, applicationId));
    return { success: true, message: `No email/form available. Call: ${local.phone || "Check website"}` };
  }
}

// ============================================================================
// Process Approved Applications (called periodically)
// ============================================================================

export async function processApprovedApplications(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;

  const approved = await db.select().from(jobCallApplications)
    .where(eq(jobCallApplications.status, "approved"))
    .orderBy(desc(jobCallApplications.matchScore));

  let applied = 0;
  for (const app of approved) {
    const result = await applyToCall(app.id);
    if (result.success) applied++;
    // Small delay between applications
    await new Promise(r => setTimeout(r, 2000));
  }

  if (applied > 0) {
    console.log(`[AutoApply] Processed ${applied} approved applications`);
  }
  return applied;
}

// ============================================================================
// User Actions: Approve, Decline, Accept
// ============================================================================

export async function approveApplication(applicationId: number, userId: number): Promise<{ success: boolean; message: string }> {
  const db = await getDb();
  if (!db) return { success: false, message: "Database unavailable" };

  const [app] = await db.select().from(jobCallApplications)
    .where(and(eq(jobCallApplications.id, applicationId), eq(jobCallApplications.userId, userId)))
    .limit(1);
  
  if (!app) return { success: false, message: "Application not found" };
  if (app.status !== "queued" && app.status !== "matched") {
    return { success: false, message: `Cannot approve — status is ${app.status}` };
  }

  await db.update(jobCallApplications)
    .set({ status: "approved", approvedAt: new Date() })
    .where(eq(jobCallApplications.id, applicationId));

  // Immediately try to apply
  return applyToCall(applicationId);
}

export async function declineApplication(applicationId: number, userId: number): Promise<{ success: boolean }> {
  const db = await getDb();
  if (!db) return { success: false };

  await db.update(jobCallApplications)
    .set({ status: "declined", declinedAt: new Date() })
    .where(and(eq(jobCallApplications.id, applicationId), eq(jobCallApplications.userId, userId)));

  return { success: true };
}

export async function acceptCall(applicationId: number, userId: number): Promise<{ success: boolean }> {
  const db = await getDb();
  if (!db) return { success: false };

  await db.update(jobCallApplications)
    .set({ status: "accepted", acceptedAt: new Date() })
    .where(and(eq(jobCallApplications.id, applicationId), eq(jobCallApplications.userId, userId)));

  return { success: true };
}

// ============================================================================
// Query Helpers
// ============================================================================

export async function getUserApplications(userId: number, statusFilter?: string): Promise<any[]> {
  const db = await getDb();
  if (!db) return [];

  let query = db.select().from(jobCallApplications)
    .where(eq(jobCallApplications.userId, userId))
    .orderBy(desc(jobCallApplications.matchedAt));

  if (statusFilter) {
    query = db.select().from(jobCallApplications)
      .where(and(eq(jobCallApplications.userId, userId), eq(jobCallApplications.status, statusFilter)))
      .orderBy(desc(jobCallApplications.matchedAt));
  }

  return query;
}

export async function getQueuedApplications(userId: number): Promise<any[]> {
  return getUserApplications(userId, "queued");
}

export async function getApplicationStats(userId: number): Promise<{
  total: number;
  matched: number;
  queued: number;
  applied: number;
  accepted: number;
  declined: number;
}> {
  const db = await getDb();
  if (!db) return { total: 0, matched: 0, queued: 0, applied: 0, accepted: 0, declined: 0 };

  const all = await db.select().from(jobCallApplications)
    .where(eq(jobCallApplications.userId, userId));

  return {
    total: all.length,
    matched: all.filter(a => a.status === "matched").length,
    queued: all.filter(a => a.status === "queued").length,
    applied: all.filter(a => a.status === "applied").length,
    accepted: all.filter(a => a.status === "accepted").length,
    declined: all.filter(a => a.status === "declined").length,
  };
}

// ============================================================================
// Preferences CRUD
// ============================================================================

export async function upsertPreferences(userId: number, data: Partial<{
  classifications: string;
  minWage: number;
  preferredWage: number;
  preferredSchedules: string;
  excludeSchedules: string;
  preferredStates: string;
  excludeStates: string;
  maxDistanceMiles: number;
  preferredContractors: string;
  excludeContractors: string;
  requiresCdl: boolean;
  requiresDrugScreen: boolean;
  autoApplyEnabled: boolean;
  autoApplyMinWage: number;
  autoApplyClassifications: string;
  autoApplyLocals: string;
  requiresApproval: boolean;
  priorityOnly: boolean;
  instantNotify: boolean;
}>): Promise<{ success: boolean }> {
  const db = await getDb();
  if (!db) return { success: false };

  const existing = await db.select().from(jobCallPreferences)
    .where(eq(jobCallPreferences.userId, userId))
    .limit(1);

  if (existing.length > 0) {
    await db.update(jobCallPreferences)
      .set(data as any)
      .where(eq(jobCallPreferences.userId, userId));
  } else {
    await db.insert(jobCallPreferences).values({ userId, ...data } as any);
  }

  return { success: true };
}

export async function getPreferences(userId: number): Promise<any | null> {
  const db = await getDb();
  if (!db) return null;

  const rows = await db.select().from(jobCallPreferences)
    .where(eq(jobCallPreferences.userId, userId))
    .limit(1);

  return rows.length > 0 ? rows[0] : null;
}
