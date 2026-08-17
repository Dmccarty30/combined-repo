/**
 * SLIM Agent Tool: Request Letter of Introduction (LOI)
 * 
 * Requests an LOI from the user's home local to present to a target local.
 * Required when tramping — most locals want to see your LOI within 48 hours of signing.
 */

import { getDb } from "../../db";
import { sql } from "drizzle-orm";
import { sendEmail as sendEmailFn } from "../../emailService";
import { registerTool, type ToolResult, type UserProfile } from "../toolRegistry";

registerTool(
  {
    name: "request_loi",
    description: "Request a Letter of Introduction (LOI) from the user's home local. The LOI is sent to a target local where the user is tramping. Most locals require it within 48 hours of signing Book 2.",
    category: "action",
    riskLevel: "medium",
    parameters: [
      { name: "targetLocalNumber", type: "number", description: "The local number where the LOI should be sent (where user is tramping to)", required: true },
    ],
    requiredProfileFields: ["firstName", "lastName", "cardNumber", "homeLocal", "phone", "email"],
  },
  async (args, profile): Promise<ToolResult> => {
    const targetLocalNumber = args.targetLocalNumber || args.targetLocal || args.target_local || args.destination_local || args.destinationLocal || args.to_local || args.toLocal || args.local_number || args.localNumber || args.local;
    const db = await getDb();
    if (!db) return { success: false, message: "Database unavailable." };

    if (!targetLocalNumber) {
      return { success: false, message: "Which local do you need the LOI sent to? Give me the number." };
    }

    const homeLocal = profile.homeLocal;
    if (!homeLocal) {
      return { success: false, message: "Need your home local number. Update your profile first." };
    }

    if (Number(targetLocalNumber) === Number(homeLocal)) {
      return { success: false, message: "You don't need an LOI for your own home local, brother." };
    }

    // 1. Get home local info
    const [homeRows] = await db.execute(sql.raw(`
      SELECT * FROM locals WHERE localNumber = ${homeLocal} LIMIT 1
    `)) as any;
    const homeLocalInfo = (homeRows as any[])[0];
    if (!homeLocalInfo) {
      return { success: false, message: `Your home local (${homeLocal}) not found in database. Update your profile.` };
    }

    // 2. Get target local info
    const [targetRows] = await db.execute(sql.raw(`
      SELECT * FROM locals WHERE localNumber = ${targetLocalNumber} LIMIT 1
    `)) as any;
    const targetLocalInfo = (targetRows as any[])[0];
    if (!targetLocalInfo) {
      return { success: false, message: `Local ${targetLocalNumber} not found. Check the number.` };
    }

    // 3. Check if LOI already requested recently
    const userId = profile.userId || profile.id;
    const [existingRows] = await db.execute(sql.raw(`
      SELECT * FROM loi_requests 
      WHERE userId = ${userId} AND targetLocalNumber = ${targetLocalNumber}
      AND status IN ('pending', 'sent', 'received')
      AND createdAt > DATE_SUB(NOW(), INTERVAL 90 DAY)
      LIMIT 1
    `)) as any;
    if ((existingRows as any[]).length > 0) {
      const existing = (existingRows as any[])[0];
      return {
        success: true,
        message: `LOI already requested for Local ${targetLocalNumber} (status: ${existing.status}). Requested on ${new Date(existing.createdAt).toLocaleDateString()}. If it's been more than a week, call your home local at ${homeLocalInfo.phone || "their office"}.`,
        data: { alreadyRequested: true, status: existing.status },
      };
    }

    // 4. Send LOI request to home local
    const homeEmail = homeLocalInfo.contactDispatch || homeLocalInfo.email;
    if (!homeEmail) {
      await db.execute(sql.raw(`
        INSERT INTO loi_requests (userId, homeLocalNumber, targetLocalNumber, status, method)
        VALUES (${userId}, ${homeLocal}, ${targetLocalNumber}, 'pending', 'phone_required')
      `));
      return {
        success: true,
        message: `Your home local (${homeLocal}, ${homeLocalInfo.city}, ${homeLocalInfo.state}) doesn't have an email on file. Call them at ${homeLocalInfo.phone || "their office"} and request an LOI be sent to Local ${targetLocalNumber} (${targetLocalInfo.city}, ${targetLocalInfo.state}). Give them your card number: ${profile.cardNumber}.`,
        data: { method: "phone_required", homePhone: homeLocalInfo.phone },
      };
    }

    // 5. Compose and send
    const targetEmail = targetLocalInfo.contactDispatch || targetLocalInfo.email || "";
    const subject = `LOI Request - ${profile.firstName} ${profile.lastName} (#${profile.cardNumber}) to Local ${targetLocalNumber}`;
    const html = `
<div style="font-family: Arial, sans-serif; max-width: 600px;">
  <p>To the Recording Secretary / Dispatch,</p>
  
  <p>I am requesting a Letter of Introduction to be sent to IBEW Local ${targetLocalNumber} (${targetLocalInfo.city}, ${targetLocalInfo.state}).</p>
  
  <table style="border-collapse: collapse; margin: 16px 0; width: 100%;">
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Member Name</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${profile.firstName} ${profile.lastName}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Card Number</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${profile.cardNumber}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Classification</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${profile.classification || "Journeyman Lineman"}</td></tr>
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Target Local</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${targetLocalNumber} (${targetLocalInfo.city}, ${targetLocalInfo.state})</td></tr>
    ${targetEmail ? `<tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Send LOI To</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${targetEmail}</td></tr>` : ""}
    <tr><td style="padding: 6px 12px; border: 1px solid #ddd; font-weight: bold;">Phone</td><td style="padding: 6px 12px; border: 1px solid #ddd;">${profile.phone}</td></tr>
  </table>
  
  <p>My dues are current${profile.duesCurrentThrough ? ` through ${profile.duesCurrentThrough}` : ""}. I have signed Book 2 at Local ${targetLocalNumber} and they are requesting my LOI.</p>
  
  <p>Thank you,<br>${profile.firstName} ${profile.lastName}<br>Card #${profile.cardNumber}<br>${profile.phone}</p>
</div>
    `.trim();

    try {
      await sendEmailFn({ to: homeEmail, subject, html });
    } catch (err: any) {
      return {
        success: false,
        message: `Email to your home local failed: ${err.message}. Call them at ${homeLocalInfo.phone || "their office"} to request the LOI.`,
      };
    }

    // 6. Record the LOI request
    await db.execute(sql.raw(`
      INSERT INTO loi_requests (userId, homeLocalNumber, targetLocalNumber, status, method, emailSentTo)
      VALUES (${userId}, ${homeLocal}, ${targetLocalNumber}, 'sent', 'email', '${homeEmail.replace(/'/g, "''")}')
    `));

    return {
      success: true,
      message: `LOI requested. Sent email to your home local (${homeLocal}, ${homeLocalInfo.city}) asking them to send your LOI to Local ${targetLocalNumber} (${targetLocalInfo.city}, ${targetLocalInfo.state})${targetEmail ? ` at ${targetEmail}` : ""}. Most halls process these within 24-48 hours. If you don't hear back, call your home local at ${homeLocalInfo.phone || "their office"}.`,
      data: { method: "email", sentTo: homeEmail, targetLocal: targetLocalNumber },
    };
  }
);
