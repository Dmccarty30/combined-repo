/**
 * Book Sign Approval Pipeline
 * ============================
 * Flow:
 * 1. SLIM (or user action) triggers a book sign request
 * 2. System composes the email using user profile data + local-specific format
 * 3. Sends PREVIEW email to the USER with "Approve & Submit" link
 * 4. User clicks approve → system sends the actual email to the local's dispatch
 * 5. Confirmation email + push notification sent to user
 * 6. Record kept in sign_book_submissions table
 *
 * Security: Approval tokens are one-time-use, expire in 24 hours.
 */

import { getDb } from "./db";
import { sql } from "drizzle-orm";
import { sendEmail } from "./emailService";
import crypto from "crypto";

// ============================================================
// TYPES
// ============================================================
interface BookSignRequest {
  userId: number;
  localNumber: number;
  bookType: "book1" | "book2" | "book3" | "book4";
  profile: UserProfile;
  terminationDate?: string;
  terminationReason?: string;
  lastEmployer?: string;
}

interface UserProfile {
  firstName: string;
  lastName: string;
  middleName?: string;
  email: string;
  phone: string;
  cardNumber: string;
  homeLocal: number;
  classification: string;
  ssnLast4: string;
  cdlClass?: string;
  cdlState?: string;
  cdlNumber?: string;
  duesCurrentThrough?: string;
  streetAddress?: string;
  city?: string;
  state?: string;
  zipCode?: string;
}

interface LocalInfo {
  localNumber: number;
  city: string;
  state: string;
  email: string;
  phone: string;
  website: string;
  contactDispatch: string;
}

// ============================================================
// TOKEN MANAGEMENT
// ============================================================
const pendingApprovals = new Map<string, {
  request: BookSignRequest;
  composedEmail: { to: string; subject: string; body: string };
  createdAt: number;
  used: boolean;
}>();

function generateApprovalToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

function isTokenValid(token: string): boolean {
  const approval = pendingApprovals.get(token);
  if (!approval) return false;
  if (approval.used) return false;
  // 24 hour expiry
  if (Date.now() - approval.createdAt > 24 * 60 * 60 * 1000) return false;
  return true;
}

// ============================================================
// LOCAL 222 SPECIFIC FORMAT
// ============================================================
function composeLocal222Email(profile: UserProfile, request: BookSignRequest): { to: string; subject: string; body: string } {
  const bodyLines = [
    `${profile.firstName} ${profile.lastName}`,
    `Card #${profile.cardNumber}`,
    `Last 4 SSN: ${profile.ssnLast4}`,
  ];

  if (request.terminationDate || request.terminationReason || request.lastEmployer) {
    bodyLines.push("");
    if (request.lastEmployer) bodyLines.push(`Last Employer: ${request.lastEmployer}`);
    if (request.terminationDate) bodyLines.push(`Termination Date: ${request.terminationDate}`);
    if (request.terminationReason) bodyLines.push(`Reason: ${request.terminationReason}`);
  }

  return {
    to: "dispatch@ibew222.org",
    subject: "Book Sign",
    body: bodyLines.join("\n"),
  };
}

// ============================================================
// GENERIC EMAIL FORMAT (for other locals)
// ============================================================
function composeGenericBookSignEmail(profile: UserProfile, local: LocalInfo, request: BookSignRequest): { to: string; subject: string; body: string } {
  const bookNum = request.bookType.replace("book", "");
  const targetEmail = local.email || local.contactDispatch || "";

  const bodyLines = [
    `To Whom It May Concern,`,
    ``,
    `I am requesting to be placed on the Book ${bookNum} Out-of-Work list at Local ${local.localNumber}.`,
    ``,
    `Name: ${profile.firstName} ${profile.lastName}`,
    `Card Number: ${profile.cardNumber}`,
    `Home Local: ${profile.homeLocal}`,
    `Classification: ${profile.classification || "Journeyman Lineman"}`,
    `Phone: ${profile.phone}`,
    `Email: ${profile.email}`,
    profile.ssnLast4 ? `Last 4 SSN: ${profile.ssnLast4}` : "",
    profile.cdlClass ? `CDL: Class ${profile.cdlClass} (${profile.cdlState})` : "",
    ``,
    `My dues are current${profile.duesCurrentThrough ? ` through ${profile.duesCurrentThrough}` : ""}.`,
    `Please confirm receipt and placement on the book.`,
    ``,
    `Thank you,`,
    `${profile.firstName} ${profile.lastName}`,
    `IBEW Local ${profile.homeLocal}`,
    `${profile.phone}`,
  ].filter(line => line !== undefined);

  return {
    to: targetEmail,
    subject: `Book ${bookNum} Sign Request - ${profile.firstName} ${profile.lastName}`,
    body: bodyLines.join("\n"),
  };
}

// ============================================================
// COMPOSE EMAIL BASED ON LOCAL
// ============================================================
function composeBookSignEmail(profile: UserProfile, local: LocalInfo, request: BookSignRequest): { to: string; subject: string; body: string } {
  // Local-specific formats
  switch (request.localNumber) {
    case 222:
      return composeLocal222Email(profile, request);
    default:
      return composeGenericBookSignEmail(profile, local, request);
  }
}

// ============================================================
// STEP 1: INITIATE — Send preview to user for approval
// ============================================================
export async function initiateBookSign(request: BookSignRequest): Promise<{
  success: boolean;
  approvalToken?: string;
  previewSent?: boolean;
  message: string;
}> {
  try {
    // Get local info
    const db = await getDb();
    if (!db) return { success: false, message: 'Database unavailable.' };
    const [locals] = await db.execute(
      sql.raw(`SELECT * FROM locals WHERE \`localNumber\` = ${request.localNumber}`)
    ) as any;
    const local = locals[0];

    if (!local) {
      return { success: false, message: `Local ${request.localNumber} not found in database.` };
    }

    if (!local.email && !local.contactDispatch) {
      return { success: false, message: `No email address on file for Local ${request.localNumber}. This local may require in-person signing.` };
    }

    // Compose the email that would be sent to the local
    const composedEmail = composeBookSignEmail(request.profile, local, request);

    if (!composedEmail.to) {
      return { success: false, message: `No dispatch email found for Local ${request.localNumber}.` };
    }

    // Generate approval token
    const token = generateApprovalToken();
    pendingApprovals.set(token, {
      request,
      composedEmail,
      createdAt: Date.now(),
      used: false,
    });

    // Build the approval URL
    const baseUrl = process.env.APP_URL || "https://ibewtrampguide.com";
    const approveUrl = `${baseUrl}/api/book-sign/approve?token=${token}`;

    // Send preview email to the USER
    const previewHtml = buildPreviewEmail(request.profile, composedEmail, local, approveUrl);

    const emailResult = await sendEmail({
      to: request.profile.email,
      subject: `IBEW TRAMP GUIDE / SLlM AI — Book Sign Ready for Approval`,
      html: previewHtml,
    });

    if (!emailResult.success) {
      return { success: false, message: `Failed to send preview email: ${emailResult.error}` };
    }

    // Record the pending submission
    const db2 = await getDb();
    const submittedDataJson = JSON.stringify({ token, composedEmail, previewSentTo: request.profile.email, createdAt: new Date().toISOString() }).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/\n/g, '\\n');
    await db2!.execute(sql.raw(`
      INSERT INTO sign_book_submissions (userId, localNumber, bookType, method, status, emailSentTo, submittedData, notes)
      VALUES (${request.userId}, ${request.localNumber}, '${request.bookType}', 'email_approval', 'pending_approval',
        '${composedEmail.to}',
        '${submittedDataJson}',
        'Awaiting user approval via email link')
    `));

    return {
      success: true,
      approvalToken: token,
      previewSent: true,
      message: `Book sign email composed and preview sent to ${request.profile.email}. Check your email and click "Approve & Submit" to send it to Local ${request.localNumber} dispatch.`,
    };
  } catch (err: any) {
    console.error("[BookSignApproval] Error initiating:", err.message);
    return { success: false, message: `Error: ${err.message}` };
  }
}

// ============================================================
// STEP 2: APPROVE — User clicks approve, we send to dispatch
// ============================================================
export async function approveBookSign(token: string): Promise<{
  success: boolean;
  message: string;
}> {
  if (!isTokenValid(token)) {
    return { success: false, message: "This approval link has expired or already been used. Please request a new book sign." };
  }

  const approval = pendingApprovals.get(token)!;
  approval.used = true; // Mark as used immediately to prevent double-submit

  const { request, composedEmail } = approval;

  try {
    // Send the actual email to the local's dispatch
    const dispatchEmailHtml = `
<div style="font-family: Arial, sans-serif; max-width: 600px;">
  ${composedEmail.body.split("\n").map(line => line ? `<p style="margin: 4px 0;">${line}</p>` : "<br>").join("")}
</div>
    `.trim();

    const emailResult = await sendEmail({
      to: composedEmail.to,
      subject: composedEmail.subject,
      html: dispatchEmailHtml,
      text: composedEmail.body,
    });

    if (!emailResult.success) {
      approval.used = false; // Allow retry
      return { success: false, message: `Failed to send email to dispatch: ${emailResult.error}. You can try again.` };
    }

    // Update the submission record
    const db3 = await getDb();
    await db3!.execute(sql.raw(`
      UPDATE sign_book_submissions
      SET status = 'submitted', updatedAt = NOW(),
          notes = 'Approved by user and sent to dispatch at ${composedEmail.to}'
      WHERE localNumber = ${request.localNumber}
        AND userId = ${request.userId}
        AND status = 'pending_approval'
      ORDER BY createdAt DESC LIMIT 1
    `));

    // Update user_book_signings
    await db3!.execute(sql.raw(`
      INSERT INTO user_book_signings (userId, localNumber, bookType, status)
      VALUES (${request.userId}, ${request.localNumber}, '${request.bookType}', 'pending')
      ON DUPLICATE KEY UPDATE status = 'pending', updatedAt = NOW()
    `));

    // Send confirmation email to user
    const confirmHtml = buildConfirmationEmail(request.profile, composedEmail, request.localNumber);
    await sendEmail({
      to: request.profile.email,
      subject: `IBEW TRAMP GUIDE / SLlM AI — Book Sign SUBMITTED to Local ${request.localNumber}`,
      html: confirmHtml,
    });

    // Send push notification
    try {
      const { sendPushNotification } = await import("./webPush");
      await sendPushNotification(request.userId, {
        title: "Book Sign Submitted",
        body: `Your book sign request was sent to Local ${request.localNumber} dispatch (${composedEmail.to}). Expect confirmation within 24-48 hours.`,
        url: "/ai-assistant",
      });
    } catch (e) {
      // Push notification is best-effort
    }

    return {
      success: true,
      message: `Book sign email sent to Local ${request.localNumber} dispatch at ${composedEmail.to}. You should be on the books within 24-48 hours. Call ${request.localNumber} dispatch if you don't hear back.`,
    };
  } catch (err: any) {
    console.error("[BookSignApproval] Error approving:", err.message);
    return { success: false, message: `Error submitting: ${err.message}` };
  }
}

// ============================================================
// EMAIL TEMPLATES
// ============================================================
function buildPreviewEmail(
  profile: UserProfile,
  composedEmail: { to: string; subject: string; body: string },
  local: LocalInfo,
  approveUrl: string
): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; background: #f5f5f5; padding: 20px;">
  <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
    
    <!-- Header -->
    <div style="background: #1a237e; color: white; padding: 20px 24px;">
      <h1 style="margin: 0; font-size: 20px;">IBEW TRAMP GUIDE / SLlM AI</h1>
      <p style="margin: 8px 0 0; opacity: 0.9; font-size: 14px;">Book Sign Ready for Your Approval</p>
    </div>
    
    <!-- Body -->
    <div style="padding: 24px;">
      <p style="font-size: 16px; color: #333;">Hey ${profile.firstName},</p>
      <p style="font-size: 14px; color: #555; line-height: 1.6;">
        SLIM has prepared your book sign email for <strong>Local ${local.localNumber} (${local.city}, ${local.state})</strong>.
        Review the email below and click <strong>"Approve & Submit"</strong> to send it to their dispatch.
      </p>
      
      <!-- Email Preview Box -->
      <div style="background: #f8f9fa; border: 1px solid #e0e0e0; border-radius: 6px; padding: 16px; margin: 20px 0;">
        <p style="margin: 0 0 4px; font-size: 12px; color: #888; text-transform: uppercase;">Email Preview</p>
        <p style="margin: 4px 0; font-size: 13px;"><strong>To:</strong> ${composedEmail.to}</p>
        <p style="margin: 4px 0; font-size: 13px;"><strong>Subject:</strong> ${composedEmail.subject}</p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 12px 0;">
        <div style="font-size: 14px; color: #333; white-space: pre-line; line-height: 1.6;">${composedEmail.body}</div>
      </div>
      
      <!-- Approve Button -->
      <div style="text-align: center; margin: 28px 0;">
        <a href="${approveUrl}" style="display: inline-block; background: #2e7d32; color: white; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-size: 16px; font-weight: bold;">
          Approve & Submit
        </a>
      </div>
      
      <p style="font-size: 12px; color: #888; text-align: center;">
        This link expires in 24 hours. If anything looks wrong, do NOT click approve — 
        open the app and update your profile, then ask SLIM to try again.
      </p>
    </div>
    
    <!-- Footer -->
    <div style="background: #f5f5f5; padding: 16px 24px; border-top: 1px solid #e0e0e0;">
      <p style="margin: 0; font-size: 11px; color: #888; text-align: center;">
        IBEW Tramp Guide &mdash; ibewtrampguide.com &mdash; Powered by SLIM AI
      </p>
    </div>
  </div>
</body>
</html>
  `.trim();
}

function buildConfirmationEmail(
  profile: UserProfile,
  composedEmail: { to: string; subject: string; body: string },
  localNumber: number
): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; background: #f5f5f5; padding: 20px;">
  <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
    
    <!-- Header -->
    <div style="background: #2e7d32; color: white; padding: 20px 24px;">
      <h1 style="margin: 0; font-size: 20px;">Book Sign SUBMITTED</h1>
      <p style="margin: 8px 0 0; opacity: 0.9; font-size: 14px;">Local ${localNumber} — ${new Date().toLocaleDateString()}</p>
    </div>
    
    <!-- Body -->
    <div style="padding: 24px;">
      <p style="font-size: 16px; color: #333;">Done, ${profile.firstName}.</p>
      <p style="font-size: 14px; color: #555; line-height: 1.6;">
        Your book sign request has been sent to <strong>${composedEmail.to}</strong>.
      </p>
      
      <!-- What was sent -->
      <div style="background: #e8f5e9; border: 1px solid #c8e6c9; border-radius: 6px; padding: 16px; margin: 20px 0;">
        <p style="margin: 0 0 8px; font-size: 13px; font-weight: bold; color: #2e7d32;">What was sent:</p>
        <p style="margin: 4px 0; font-size: 13px;"><strong>To:</strong> ${composedEmail.to}</p>
        <p style="margin: 4px 0; font-size: 13px;"><strong>Subject:</strong> ${composedEmail.subject}</p>
        <div style="font-size: 13px; color: #333; white-space: pre-line; margin-top: 8px;">${composedEmail.body}</div>
      </div>
      
      <!-- Next Steps -->
      <div style="background: #fff3e0; border: 1px solid #ffe0b2; border-radius: 6px; padding: 16px; margin: 20px 0;">
        <p style="margin: 0 0 8px; font-size: 13px; font-weight: bold; color: #e65100;">Next Steps:</p>
        <p style="margin: 4px 0; font-size: 13px;">1. Local ${localNumber} processes your request (usually 24-48 hours)</p>
        <p style="margin: 4px 0; font-size: 13px;">2. If you don't hear back, call dispatch: check the app for their number</p>
        <p style="margin: 4px 0; font-size: 13px;">3. Remember to RE-SIGN between the 10th-16th of every month</p>
      </div>
    </div>
    
    <!-- Footer -->
    <div style="background: #f5f5f5; padding: 16px 24px; border-top: 1px solid #e0e0e0;">
      <p style="margin: 0; font-size: 11px; color: #888; text-align: center;">
        IBEW Tramp Guide &mdash; ibewtrampguide.com &mdash; Powered by SLIM AI
      </p>
    </div>
  </div>
</body>
</html>
  `.trim();
}

// ============================================================
// APPROVAL PAGE HTML (returned when user clicks the approve link)
// ============================================================
export function buildApprovalPageHtml(success: boolean, message: string): string {
  const bgColor = success ? "#2e7d32" : "#c62828";
  const icon = success ? "✓" : "✗";
  const title = success ? "Book Sign Submitted!" : "Submission Failed";

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} — IBEW Tramp Guide</title>
</head>
<body style="font-family: Arial, sans-serif; background: #f5f5f5; padding: 40px 20px; margin: 0;">
  <div style="max-width: 500px; margin: 0 auto; text-align: center;">
    <div style="background: ${bgColor}; color: white; width: 80px; height: 80px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 40px; margin-bottom: 20px;">
      ${icon}
    </div>
    <h1 style="color: #333; margin: 0 0 12px;">${title}</h1>
    <p style="color: #555; font-size: 16px; line-height: 1.6;">${message}</p>
    <a href="https://ibewtrampguide.com/ai-assistant" style="display: inline-block; margin-top: 24px; background: #1a237e; color: white; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px;">
      Open IBEW Tramp Guide
    </a>
  </div>
</body>
</html>
  `.trim();
}
