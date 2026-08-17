/**
 * Email Service — Sends transactional emails via Gmail SMTP (Nodemailer).
 * 
 * Two separate notification channels:
 * 1. Job Calls / Out-of-Work — job postings at watched locals
 * 2. Storm Alerts — storm roster updates and new storm calls
 * 
 * Each channel has its own email template and structure.
 */

import nodemailer from "nodemailer";

const SMTP_HOST = process.env.SMTP_HOST || "smtp.gmail.com";
const SMTP_PORT = parseInt(process.env.SMTP_PORT || "587");
const SMTP_USER = process.env.SMTP_USER || "";
const SMTP_PASS = process.env.SMTP_PASS || "";
const SMTP_FROM_NAME = process.env.SMTP_FROM_NAME || "IBEW TRAMP GUIDE / SLlM AI";
const SMTP_FROM_EMAIL = process.env.SMTP_FROM_EMAIL || "";

// Create reusable transporter
let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: false, // TLS on port 587
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });
  }
  return transporter;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Check if email service is configured
 */
export function isEmailConfigured(): boolean {
  return !!(SMTP_USER && SMTP_PASS && SMTP_FROM_EMAIL);
}

/**
 * Send a raw email
 */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<SendEmailResult> {
  if (!isEmailConfigured()) {
    console.warn("[EmailService] SMTP not configured, skipping email");
    return { success: false, error: "SMTP not configured" };
  }

  try {
    const transport = getTransporter();
    const info = await transport.sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_FROM_EMAIL}>`,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text || opts.html.replace(/<[^>]+>/g, ""),
    });

    console.log(`[EmailService] Email sent to ${opts.to}: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (err: any) {
    console.error(`[EmailService] Failed to send email to ${opts.to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Verify SMTP connection is working
 */
export async function verifyEmailConnection(): Promise<boolean> {
  if (!isEmailConfigured()) return false;
  try {
    const transport = getTransporter();
    await transport.verify();
    console.log("[EmailService] SMTP connection verified successfully");
    return true;
  } catch (err: any) {
    console.error("[EmailService] SMTP verification failed:", err.message);
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// CHANNEL 1: JOB CALLS / OUT-OF-WORK EMAIL TEMPLATE
// ═══════════════════════════════════════════════════════════════════════════════

export interface JobCallEmailData {
  localNumber: number;
  city: string;
  state: string;
  callCount: number;
  jobBoardUrl?: string;
  jobs?: Array<{
    contractor?: string;
    classification?: string;
    numCalls?: number;
    wage?: string;
    location?: string;
  }>;
}

/**
 * Send a Job Calls notification email.
 * Clean, professional format showing new job calls at watched locals.
 */
export async function sendJobCallsEmail(
  toEmail: string,
  userName: string,
  locals: JobCallEmailData[]
): Promise<SendEmailResult> {
  const totalCalls = locals.reduce((sum, l) => sum + l.callCount, 0);
  const subject = `IBEW TRAMP GUIDE / SLlM AI — ⚡ ${totalCalls} New Job Call${totalCalls > 1 ? "s" : ""} at ${locals.length} Watched Local${locals.length > 1 ? "s" : ""}`;

  const localBlocks = locals.map(local => {
    let jobRows = "";
    if (local.jobs && local.jobs.length > 0) {
      jobRows = local.jobs.slice(0, 5).map(j => `
        <tr style="border-bottom: 1px solid #333;">
          <td style="padding: 6px 8px; color: #ccc; font-size: 12px;">${j.contractor || "—"}</td>
          <td style="padding: 6px 8px; color: #ccc; font-size: 12px;">${j.classification || "—"}</td>
          <td style="padding: 6px 8px; color: #fbbf24; font-size: 12px; text-align: center;">${j.numCalls || "—"}</td>
          <td style="padding: 6px 8px; color: #ccc; font-size: 12px;">${j.wage || "—"}</td>
        </tr>
      `).join("");

      if (local.jobs.length > 5) {
        jobRows += `<tr><td colspan="4" style="padding: 6px 8px; color: #666; font-size: 11px;">...and ${local.jobs.length - 5} more</td></tr>`;
      }
    }

    return `
      <div style="background: #1a1a1a; border: 1px solid #333; border-left: 3px solid #fbbf24; margin-bottom: 16px; padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <h3 style="margin: 0; color: #fff; font-size: 16px; font-family: monospace;">
            LOCAL #${local.localNumber} — ${local.city}, ${local.state}
          </h3>
          <span style="background: #fbbf24; color: #000; padding: 2px 8px; font-size: 12px; font-weight: bold;">
            ${local.callCount} CALL${local.callCount > 1 ? "S" : ""}
          </span>
        </div>
        ${jobRows ? `
          <table style="width: 100%; border-collapse: collapse; margin-top: 8px;">
            <thead>
              <tr style="border-bottom: 2px solid #444;">
                <th style="padding: 4px 8px; color: #888; font-size: 11px; text-align: left; text-transform: uppercase;">Contractor</th>
                <th style="padding: 4px 8px; color: #888; font-size: 11px; text-align: left; text-transform: uppercase;">Class</th>
                <th style="padding: 4px 8px; color: #888; font-size: 11px; text-align: center; text-transform: uppercase;">#</th>
                <th style="padding: 4px 8px; color: #888; font-size: 11px; text-align: left; text-transform: uppercase;">Wage</th>
              </tr>
            </thead>
            <tbody>${jobRows}</tbody>
          </table>
        ` : ""}
        ${local.jobBoardUrl ? `
          <a href="${local.jobBoardUrl}" style="display: inline-block; margin-top: 12px; color: #06b6d4; font-size: 12px; text-decoration: none; font-family: monospace;">
            → View Job Board
          </a>
        ` : ""}
      </div>
    `;
  }).join("");

  const html = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
    <body style="margin: 0; padding: 0; background: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', monospace;">
      <div style="max-width: 600px; margin: 0 auto; padding: 24px;">
        <!-- Header -->
        <div style="border-bottom: 2px solid #fbbf24; padding-bottom: 16px; margin-bottom: 24px;">
          <h1 style="margin: 0; color: #fbbf24; font-size: 20px; font-family: monospace; letter-spacing: 1px;">
            ⚡ TRAMP GUIDE — JOB CALLS
          </h1>
          <p style="margin: 8px 0 0; color: #666; font-size: 12px; font-family: monospace;">
            ${new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })} • ${new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "America/New_York" })} EST
          </p>
        </div>

        <!-- Summary -->
        <p style="color: #ccc; font-size: 14px; margin-bottom: 20px;">
          Hey ${userName || "Brother"},<br><br>
          <strong style="color: #fff;">${totalCalls} new job call${totalCalls > 1 ? "s" : ""}</strong> found at 
          <strong style="color: #fff;">${locals.length} watched local${locals.length > 1 ? "s" : ""}</strong>.
        </p>

        <!-- Local Blocks -->
        ${localBlocks}

        <!-- Footer -->
        <div style="border-top: 1px solid #333; margin-top: 32px; padding-top: 16px;">
          <p style="color: #555; font-size: 11px; font-family: monospace; text-align: center;">
            IBEW TRAMP GUIDE • JOB CALL NOTIFICATIONS<br>
            <a href="https://ibewtrampguide.com/dashboard" style="color: #06b6d4; text-decoration: none;">Manage notification preferences</a>
          </p>
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail({ to: toEmail, subject, html });
}

// ═══════════════════════════════════════════════════════════════════════════════
// CHANNEL 2: STORM ALERTS EMAIL TEMPLATE
// ═══════════════════════════════════════════════════════════════════════════════

export interface StormAlertEmailData {
  company: string;
  status: "new" | "updated" | "active";
  signupUrl?: string;
  contactInfo?: string;
  phone?: string;
  lastChecked?: string;
  changes?: string; // Description of what changed
}

/**
 * Send a Storm Alert notification email.
 * Urgent, high-visibility format for storm roster updates.
 */
export async function sendStormAlertEmail(
  toEmail: string,
  userName: string,
  storms: StormAlertEmailData[]
): Promise<SendEmailResult> {
  const newCount = storms.filter(s => s.status === "new").length;
  const updatedCount = storms.filter(s => s.status === "updated").length;

  let subject = `IBEW TRAMP GUIDE / SLlM AI — 🌩️ STORM ALERT: `;
  if (newCount > 0 && updatedCount > 0) {
    subject += `${newCount} New + ${updatedCount} Updated Storm Roster${updatedCount > 1 ? "s" : ""}`;
  } else if (newCount > 0) {
    subject += `${newCount} New Storm Roster${newCount > 1 ? "s" : ""} Available`;
  } else {
    subject += `${updatedCount} Storm Roster Update${updatedCount > 1 ? "s" : ""}`;
  }

  const stormBlocks = storms.map(storm => {
    const statusColor = storm.status === "new" ? "#ef4444" : storm.status === "updated" ? "#f59e0b" : "#22c55e";
    const statusLabel = storm.status === "new" ? "NEW" : storm.status === "updated" ? "UPDATED" : "ACTIVE";

    return `
      <div style="background: #1a1a1a; border: 1px solid #333; border-left: 3px solid ${statusColor}; margin-bottom: 12px; padding: 16px;">
        <div style="margin-bottom: 8px;">
          <span style="background: ${statusColor}; color: #fff; padding: 2px 8px; font-size: 10px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px;">
            ${statusLabel}
          </span>
        </div>
        <h3 style="margin: 8px 0 4px; color: #fff; font-size: 16px; font-family: monospace;">
          ${storm.company}
        </h3>
        ${storm.changes ? `<p style="color: #f59e0b; font-size: 12px; margin: 4px 0;">${storm.changes}</p>` : ""}
        ${storm.contactInfo ? `<p style="color: #999; font-size: 12px; margin: 4px 0;">📞 ${storm.contactInfo}</p>` : ""}
        ${storm.phone ? `<p style="color: #999; font-size: 12px; margin: 4px 0;">📱 ${storm.phone}</p>` : ""}
        ${storm.signupUrl ? `
          <a href="${storm.signupUrl}" style="display: inline-block; margin-top: 10px; background: #ef4444; color: #fff; padding: 8px 16px; font-size: 12px; font-weight: bold; text-decoration: none; text-transform: uppercase; letter-spacing: 1px; font-family: monospace;">
            SIGN UP NOW →
          </a>
        ` : ""}
        ${storm.lastChecked ? `<p style="color: #555; font-size: 10px; margin-top: 8px; font-family: monospace;">Last checked: ${storm.lastChecked}</p>` : ""}
      </div>
    `;
  }).join("");

  const html = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
    <body style="margin: 0; padding: 0; background: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', monospace;">
      <div style="max-width: 600px; margin: 0 auto; padding: 24px;">
        <!-- Header — RED for urgency -->
        <div style="border-bottom: 2px solid #ef4444; padding-bottom: 16px; margin-bottom: 24px;">
          <h1 style="margin: 0; color: #ef4444; font-size: 22px; font-family: monospace; letter-spacing: 1px;">
            🌩️ STORM ALERT
          </h1>
          <p style="margin: 8px 0 0; color: #666; font-size: 12px; font-family: monospace;">
            ${new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })} • ${new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "America/New_York" })} EST
          </p>
        </div>

        <!-- Urgency Banner -->
        <div style="background: #7f1d1d; border: 1px solid #ef4444; padding: 12px 16px; margin-bottom: 20px;">
          <p style="margin: 0; color: #fca5a5; font-size: 13px; font-weight: bold;">
            ⚠️ STORM WORK AVAILABLE — ACT FAST
          </p>
          <p style="margin: 4px 0 0; color: #999; font-size: 11px;">
            ${storms.length} contractor${storms.length > 1 ? "s" : ""} with storm roster activity. Sign up immediately for best placement.
          </p>
        </div>

        <!-- Summary -->
        <p style="color: #ccc; font-size: 14px; margin-bottom: 20px;">
          Hey ${userName || "Brother"},<br><br>
          Storm roster activity detected. The following contractors have ${newCount > 0 ? "new rosters" : "updates"}:
        </p>

        <!-- Storm Blocks -->
        ${stormBlocks}

        <!-- CTA -->
        <div style="text-align: center; margin: 24px 0;">
          <a href="https://ibewtrampguide.com/storm-roster" style="display: inline-block; background: #ef4444; color: #fff; padding: 12px 32px; font-size: 14px; font-weight: bold; text-decoration: none; text-transform: uppercase; letter-spacing: 1px; font-family: monospace;">
            VIEW ALL STORM ROSTERS →
          </a>
        </div>

        <!-- Footer -->
        <div style="border-top: 1px solid #333; margin-top: 32px; padding-top: 16px;">
          <p style="color: #555; font-size: 11px; font-family: monospace; text-align: center;">
            IBEW TRAMP GUIDE • STORM NOTIFICATIONS<br>
            Monitoring 24/7 • Updated every 30 minutes<br>
            <a href="https://ibewtrampguide.com/dashboard" style="color: #06b6d4; text-decoration: none;">Manage notification preferences</a>
          </p>
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail({ to: toEmail, subject, html });
}

/**
 * Send a test email to verify the service is working
 */
export async function sendTestEmail(toEmail: string): Promise<SendEmailResult> {
  return sendEmail({
    to: toEmail,
    subject: "IBEW TRAMP GUIDE / SLlM AI — Email Notifications Active",
    html: `
      <div style="background: #0a0a0a; padding: 24px; font-family: monospace;">
        <h2 style="color: #fbbf24; margin: 0 0 16px;">⚡ Email Notifications Active</h2>
        <p style="color: #ccc; font-size: 14px;">
          Your email notifications are working! You'll receive:
        </p>
        <ul style="color: #999; font-size: 13px; line-height: 2;">
          <li><strong style="color: #fbbf24;">Job Call Alerts</strong> — New postings at your watched locals</li>
          <li><strong style="color: #ef4444;">Storm Alerts</strong> — Storm roster updates and new storm calls</li>
        </ul>
        <p style="color: #666; font-size: 11px; margin-top: 24px; border-top: 1px solid #333; padding-top: 12px;">
          IBEW Tramp Guide • ${new Date().toLocaleString("en-US", { timeZone: "America/New_York" })} EST
        </p>
      </div>
    `,
  });
}
