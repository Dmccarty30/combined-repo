/**
 * SLIM Agent Tool: Send Email
 * 
 * Sends emails on behalf of the user — to locals, contractors, or anyone.
 * Uses the system SMTP (ibewtrampguide@gmail.com) with user's info in the body.
 */

import { sendEmail as sendEmailFn } from "../../emailService";
import { registerTool, type ToolResult, type UserProfile } from "../toolRegistry";

registerTool(
  {
    name: "send_email",
    description: "Send an email on behalf of the user. Used for contacting locals, contractors, or requesting information. The email is sent from the system address with the user's name and contact info included.",
    category: "action",
    riskLevel: "medium",
    parameters: [
      { name: "to", type: "string", description: "Recipient email address", required: true },
      { name: "subject", type: "string", description: "Email subject line", required: true },
      { name: "body", type: "string", description: "Email body text (plain text or brief description — will be formatted professionally)", required: true },
      { name: "purpose", type: "string", description: "Purpose of the email for logging", required: false, enum: ["sign_book", "loi_request", "job_inquiry", "general", "storm_signup"] },
    ],
    requiredProfileFields: ["firstName", "lastName", "phone", "email"],
  },
  async (args, profile): Promise<ToolResult> => {
    const { to, subject, body, purpose } = args;

    if (!to || !to.includes("@")) {
      return { success: false, message: "Need a valid email address to send to." };
    }
    if (!subject) {
      return { success: false, message: "Need a subject line. What's this email about?" };
    }
    if (!body) {
      return { success: false, message: "Need the email content. What do you want to say?" };
    }

    const html = formatEmail(profile, subject, body);

    try {
      await sendEmailFn({ to, subject, html });
      return {
        success: true,
        message: `Email sent to ${to}. Subject: "${subject}". They'll see it's from ${profile.firstName} ${profile.lastName} (Local ${profile.homeLocal}).`,
        data: { to, subject, purpose: purpose || "general", sentAt: new Date().toISOString() },
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Email failed to send: ${err.message}. Check the address and try again, or call them directly.`,
      };
    }
  }
);

function formatEmail(profile: UserProfile, subject: string, body: string): string {
  return `
<div style="font-family: Arial, sans-serif; max-width: 600px; line-height: 1.6;">
  ${body.includes("<") ? body : `<p>${body.replace(/\n/g, "<br>")}</p>`}
  
  <hr style="margin: 24px 0; border: none; border-top: 1px solid #ddd;">
  <p style="color: #555; font-size: 14px;">
    <strong>${profile.firstName} ${profile.lastName}</strong><br>
    IBEW Local ${profile.homeLocal} | ${profile.classification || "Journeyman Lineman"}<br>
    Card #${profile.cardNumber}<br>
    ${profile.phone} | ${profile.email}
  </p>
</div>
  `.trim();
}
