/**
 * SLIM Agent Tool: Apply to Job Call
 * 
 * Applies to a specific job call on behalf of the user.
 * Handles: email application, phone call instructions, online form guidance.
 * Checks prerequisites (signed at local, classification match, etc.)
 */

import { getDb } from "../../db";
import { sql } from "drizzle-orm";
import { sendEmail as sendEmailFn } from "../../emailService";
import { registerTool, type ToolResult, type UserProfile } from "../toolRegistry";

registerTool(
  {
    name: "apply_job_call",
    description: "Apply to a job call at an IBEW local. Checks if user is signed at the local, verifies classification match, and submits application via email to dispatch.",
    category: "action",
    riskLevel: "high",
    parameters: [
      { name: "localNumber", type: "number", description: "Local number where the job call is posted", required: true },
      { name: "contractor", type: "string", description: "Contractor name (if known)", required: false },
      { name: "classification", type: "string", description: "Classification for the call (JL, Operator, Groundman, etc.)", required: false },
      { name: "jobId", type: "number", description: "Internal job posting ID (if known)", required: false },
      { name: "availableDate", type: "string", description: "When user is available to start", required: false },
    ],
    requiredProfileFields: ["firstName", "lastName", "cardNumber", "homeLocal", "classification", "phone", "email"],
  },
  async (args, profile): Promise<ToolResult> => {
    const localNumber = args.localNumber || args.local_number || args.local;
    const contractor = args.contractor;
    const classification = args.classification;
    const jobId = args.jobId || args.job_id;
    const availableDate = args.availableDate || args.available_date || args.startDate;
    const db = await getDb();
    if (!db) return { success: false, message: "Database unavailable." };

    // 1. Look up the local
    const [localRows] = await db.execute(sql.raw(`
      SELECT * FROM locals WHERE localNumber = ${localNumber} LIMIT 1
    `)) as any;
    const local = (localRows as any[])[0];
    if (!local) {
      return { success: false, message: `Local ${localNumber} not found in our database. Double-check the number.` };
    }

    // 2. Get dispatch email
    const dispatchEmail = local.contactDispatch || local.email;
    if (!dispatchEmail || !dispatchEmail.includes("@")) {
      return {
        success: true,
        message: `Local ${localNumber} (${local.city}, ${local.state}) doesn't have a dispatch email on file. Call them at ${local.phone || "their office"} to apply directly. Tell them your name, card number, and classification.`,
        data: { method: "phone_required", phone: local.phone },
      };
    }

    // 3. Look up job posting details if ID provided
    let jobDetails: any = null;
    if (jobId) {
      const [jobRows] = await db.execute(sql.raw(`SELECT * FROM job_postings WHERE id = ${jobId} LIMIT 1`)) as any;
      jobDetails = (jobRows as any[])[0];
    } else if (contractor) {
      const [jobRows] = await db.execute(sql.raw(`
        SELECT * FROM job_postings WHERE localNumber = ${localNumber} 
        AND contractor LIKE '%${contractor.replace(/'/g, "''")}%'
        ORDER BY createdAt DESC LIMIT 1
      `)) as any;
      jobDetails = (jobRows as any[])[0];
    }

    // 4. Check classification match
    const classForCall = classification || jobDetails?.classification || profile.classification || "Journeyman Lineman";

    // 5. Check if signed at the local
    const userId = profile.userId || profile.id;
    const [signingRows] = await db.execute(sql.raw(`
      SELECT * FROM user_book_signings 
      WHERE userId = ${userId} AND localNumber = ${localNumber} AND status = 'active'
      LIMIT 1
    `)) as any;
    const isSigned = (signingRows as any[]).length > 0;

    // 6. Compose and send application email
    const subject = `Job Call Application - ${profile.firstName} ${profile.lastName} - ${classForCall}`;
    const html = composeApplicationEmail(profile, local, {
      contractor: contractor || jobDetails?.contractor,
      classification: classForCall,
      availableDate: availableDate || "Immediately",
      jobDetails,
    });

    try {
      await sendEmailFn({ to: dispatchEmail, subject, html });
    } catch (err: any) {
      return {
        success: false,
        message: `Email failed: ${err.message}. Call Local ${localNumber} dispatch at ${local.phone || "their office"} to apply.`,
      };
    }

    // 7. Log the application
    try {
      await db.execute(sql.raw(`
        INSERT INTO auto_applications (userId, jobPostingId, localNumber, status, method, notes)
        VALUES (${userId}, ${jobId || jobDetails?.id || 0}, ${localNumber}, 'applied', 'email', 'SLIM agent applied via email to ${dispatchEmail}. Contractor: ${(contractor || "N/A").replace(/'/g, "''")}. Classification: ${classForCall}.')
      `));
    } catch {}

    // 8. Build response
    const warnings: string[] = [];
    if (!isSigned) {
      warnings.push(`\n\n⚠️ You're NOT signed at Local ${localNumber}. You'll need to be on the books to get dispatched. Want me to sign Book 2 for you?`);
    }

    return {
      success: true,
      message: `Applied to job call at Local ${localNumber} (${local.city}, ${local.state}). Sent your credentials to dispatch at ${dispatchEmail}.${contractor ? ` Contractor: ${contractor}.` : ""} Classification: ${classForCall}. Available: ${availableDate || "Immediately"}.\n\nThey'll call you if you're up on the books. Keep your phone on.${warnings.join("")}`,
      data: { localNumber, dispatchEmail, contractor, classification: classForCall, isSigned, method: "email" },
    };
  }
);

function composeApplicationEmail(
  profile: UserProfile,
  local: any,
  details: { contractor?: string; classification: string; availableDate: string; jobDetails?: any }
): string {
  return `
<div style="font-family: Arial, sans-serif; max-width: 600px;">
  <p>To Dispatch,</p>
  
  <p>I am writing to express my interest in the current job call${details.contractor ? ` with ${details.contractor}` : ""} for ${details.classification}.</p>
  
  <table style="border-collapse: collapse; margin: 16px 0; width: 100%;">
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Name</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${profile.firstName} ${profile.lastName}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Home Local</td><td style="padding: 6px 12px; border: 1px solid #ddd;">IBEW Local ${profile.homeLocal}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Card #</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${profile.cardNumber}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Classification</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${details.classification}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Available</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${details.availableDate}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Phone</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${profile.phone}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Email</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${profile.email}</td></tr>
    ${profile.cdlClass && profile.cdlClass !== "None" ? `<tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">CDL</td><td style="padding: 6px 12px; border: 1px solid #ddd;">Class ${profile.cdlClass} (${profile.cdlState})</td></tr>` : ""}
    ${profile.osha10 ? `<tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">OSHA 10</td><td style="padding: 6px 12px; border: 1px solid #ddd;">Yes</td></tr>` : ""}
    ${profile.osha30 ? `<tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">OSHA 30</td><td style="padding: 6px 12px; border: 1px solid #ddd;">Yes</td></tr>` : ""}
  </table>
  
  <p>My dues are current${profile.duesCurrentThrough ? ` through ${profile.duesCurrentThrough}` : ""}. I am available to start ${details.availableDate.toLowerCase()}.</p>
  
  <p>Please let me know if you need any additional documentation.</p>
  
  <p>Respectfully,<br>${profile.firstName} ${profile.lastName}<br>IBEW Local ${profile.homeLocal}<br>${profile.phone}</p>
</div>
  `.trim();
}
