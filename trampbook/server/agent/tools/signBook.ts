/**
 * SLIM Agent Tool: Sign Book
 * 
 * Signs Book 2 (or 1/3/4) at any IBEW local on behalf of the user.
 * NOW uses the approval pipeline:
 *   1. Composes the email
 *   2. Sends PREVIEW to user's email
 *   3. User clicks "Approve & Submit" → email goes to dispatch
 *   4. Confirmation sent back to user
 * 
 * For in-person-only locals, provides instructions.
 */

import { getDb } from "../../db";
import { sql } from "drizzle-orm";
import { initiateBookSign } from "../../bookSignApproval";
import { registerTool, type ToolResult, type UserProfile } from "../toolRegistry";

// ============================================================================
// Tool Registration
// ============================================================================

registerTool(
  {
    name: "sign_book",
    description: "Sign the out-of-work book (Book 2, 1, 3, or 4) at an IBEW local. Composes the sign email and sends it to the user for approval before submitting to dispatch.",
    category: "action",
    riskLevel: "high",
    parameters: [
      { name: "localNumber", type: "number", description: "The IBEW local number to sign at", required: true },
      { name: "bookType", type: "string", description: "Which book to sign", required: false, default: "book2", enum: ["book1", "book2", "book3", "book4"] },
      { name: "terminationDate", type: "string", description: "Date of termination from last job (if applicable)", required: false },
      { name: "terminationReason", type: "string", description: "Reason for termination (quit, laid off, RIF, etc.)", required: false },
      { name: "lastEmployer", type: "string", description: "Name of last employer/contractor", required: false },
    ],
    requiredProfileFields: ["firstName", "lastName", "cardNumber", "homeLocal", "classification", "phone", "email", "ssnLast4"],
  },
  async (args, profile): Promise<ToolResult> => {
    const localNumber = args.localNumber || args.local_number || args.local || args.targetLocal || args.target_local;
    const bookType = args.bookType || args.book_type || args.book || "book1";
    const terminationDate = args.terminationDate || args.termination_date || args.termDate || "";
    const terminationReason = args.terminationReason || args.termination_reason || args.reason || "";
    const lastEmployer = args.lastEmployer || args.last_employer || args.employer || "";

    if (!localNumber || isNaN(Number(localNumber))) {
      return { success: false, message: "Need a valid local number. Which local do you want to sign at?" };
    }

    const db = await getDb();
    if (!db) return { success: false, message: "Database unavailable. Try again in a minute." };

    // 1. Get local info
    const [localRows] = await db.execute(sql.raw(`
      SELECT * FROM locals WHERE localNumber = ${localNumber} LIMIT 1
    `)) as any;
    const local = (localRows as any[])[0];
    if (!local) {
      return { success: false, message: `Local ${localNumber} not found in our database. Double-check the number.` };
    }

    // 2. Check if already signed
    const [existingRows] = await db.execute(sql.raw(`
      SELECT * FROM user_book_signings 
      WHERE userId = ${profile.userId || profile.id} AND localNumber = ${localNumber} AND status = 'active'
      LIMIT 1
    `)) as any;
    if ((existingRows as any[]).length > 0) {
      const existing = (existingRows as any[])[0];
      const resignBy = existing.resignBy ? new Date(existing.resignBy).toLocaleDateString() : "the 10th-16th of this month";
      return {
        success: true,
        message: `You're already signed at Local ${localNumber} (${local.city}, ${local.state}). Resign by: ${resignBy}. No action needed unless you fell off the books.`,
        data: { alreadySigned: true, resignBy },
      };
    }

    // 3. Determine sign method
    const signMethod = determineSignMethod(local);

    // 4. Execute based on method
    if (signMethod === "in_person") {
      return executeInPersonInstructions(local, localNumber, bookType);
    }

    // 5. Use the approval pipeline (email method)
    const result = await initiateBookSign({
      userId: (profile.userId || profile.id) as number,
      localNumber: Number(localNumber),
      bookType: bookType as "book1" | "book2",
      profile: profile as any,
      terminationDate,
      terminationReason,
      lastEmployer,
    });

    if (result.success) {
      return {
        success: true,
        message: `Got it. I composed your book sign email for Local ${localNumber} (${local.city}, ${local.state}). Check your email at ${profile.email} — there's a preview with an "Approve & Submit" button. Click it and the email fires straight to their dispatch at ${local.email || local.contactDispatch}. Once you approve, you're on the books within 24-48 hours.`,
        data: { method: "email_approval", localNumber, previewSentTo: profile.email, approvalToken: result.approvalToken },
      };
    } else {
      return {
        success: false,
        message: result.message || `Couldn't set up the book sign. Call Local ${localNumber} dispatch directly at ${local.phone || "their office"}.`,
      };
    }
  }
);

// ============================================================================
// Execution Methods
// ============================================================================

function executeInPersonInstructions(local: any, localNumber: number, bookType: string): ToolResult {
  const bookNum = bookType.replace("book", "");
  const address = [local.address, local.city, local.state, local.zip].filter(Boolean).join(", ");
  const hours = local.office_hours || "Mon-Fri 7:00 AM - 3:30 PM (call to confirm)";

  return {
    success: true,
    message: `Local ${localNumber} requires in-person sign for Book ${bookNum}.\n\nAddress: ${address || "Check their website"}\nPhone: ${local.phone || "N/A"}\nHours: ${hours}\n\nBring: Valid IBEW card, photo ID, and your term slip from last employer. Some halls want a copy of your CDL and certs too — better to have it and not need it.`,
    data: { method: "in_person", localNumber, address, phone: local.phone },
  };
}

// ============================================================================
// Helpers
// ============================================================================

function determineSignMethod(local: any): "email" | "in_person" | "online" {
  // Known in-person-only locals
  const inPersonOnly = [47, 440, 1245]; // Add more as we learn
  if (inPersonOnly.includes(local.localNumber)) return "in_person";

  // If they have a dispatch email, assume email works
  if (local.contactDispatch || local.email) return "email";

  return "in_person";
}
