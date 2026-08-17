/**
 * Email templates for Hire-On feature:
 * - LOI request emails (sent to home local dispatch)
 * - Sign Book submission emails (sent to target local dispatch)
 */
import nodemailer from "nodemailer";

const SMTP_HOST = process.env.SMTP_HOST || "smtp.gmail.com";
const SMTP_PORT = parseInt(process.env.SMTP_PORT || "587");
const SMTP_USER = process.env.SMTP_USER || "";
const SMTP_PASS = process.env.SMTP_PASS || "";
const SMTP_FROM_NAME = process.env.SMTP_FROM_NAME || "IBEW TRAMP GUIDE / SLlM AI";
const SMTP_FROM_EMAIL = process.env.SMTP_FROM_EMAIL || "";

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: false,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }
  return transporter;
}

interface LoiEmailParams {
  toEmail: string;
  memberName: string;
  cardNumber: string;
  homeLocalNumber: number;
  targetLocalNumber: number;
}

/**
 * Send LOI request email to user's home local.
 * Asks the home local dispatch to send a Letter of Introduction
 * to the target local on behalf of the member.
 */
export async function sendLoiRequestEmail(params: LoiEmailParams): Promise<boolean> {
  if (!SMTP_USER || !SMTP_PASS) {
    console.warn("[hireOnEmail] SMTP not configured, skipping LOI email");
    return false;
  }

  const subject = `IBEW TRAMP GUIDE / SLlM AI — LOI Request — ${params.memberName} (Card #${params.cardNumber}) to Local ${params.targetLocalNumber}`;
  
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #d97706;">Letter of Introduction Request</h2>
      <p>This is an automated request from the IBEW Tramp Guide application.</p>
      
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Member Name</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${params.memberName}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Card Number</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${params.cardNumber}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Home Local</td><td style="padding: 8px; border: 1px solid #e5e7eb;">IBEW Local ${params.homeLocalNumber}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Target Local</td><td style="padding: 8px; border: 1px solid #e5e7eb;">IBEW Local ${params.targetLocalNumber}</td></tr>
      </table>

      <p><strong>Request:</strong> Please send a Letter of Introduction (LOI) to IBEW Local ${params.targetLocalNumber} on behalf of the above member, confirming their good standing and membership in Local ${params.homeLocalNumber}.</p>
      
      <p style="color: #6b7280; font-size: 12px; margin-top: 24px;">
        This email was sent via the IBEW Tramp Guide PWA (ibewtrampguide.com).
        If you have questions, please contact the member directly.
      </p>
    </div>
  `;

  try {
    await getTransporter().sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_FROM_EMAIL}>`,
      to: params.toEmail,
      subject,
      html,
    });
    console.log(`[hireOnEmail] LOI request sent to ${params.toEmail}`);
    return true;
  } catch (err: any) {
    console.error(`[hireOnEmail] Failed to send LOI email:`, err.message);
    return false;
  }
}

interface SignBookEmailParams {
  toEmail: string;
  memberName: string;
  cardNumber: string;
  homeLocal: number;
  classification: string;
  localNumber: number;
  credentials: Array<{ credentialType: string; label?: string | null; fileUrl: string; credentialNumber?: string | null }>;
  notes?: string;
}

/**
 * Send sign book submission email to target local's dispatch.
 * Includes member info and links to uploaded credentials.
 */
export async function sendSignBookEmail(params: SignBookEmailParams): Promise<boolean> {
  if (!SMTP_USER || !SMTP_PASS) {
    console.warn("[hireOnEmail] SMTP not configured, skipping sign book email");
    return false;
  }

  const subject = `IBEW TRAMP GUIDE / SLlM AI — Book 2 Sign Request — ${params.memberName} (Local ${params.homeLocal}) — Card #${params.cardNumber}`;

  const credentialRows = params.credentials.map(c => `
    <tr>
      <td style="padding: 8px; border: 1px solid #e5e7eb;">${c.label || c.credentialType}</td>
      <td style="padding: 8px; border: 1px solid #e5e7eb;">${c.credentialNumber || "—"}</td>
      <td style="padding: 8px; border: 1px solid #e5e7eb;"><a href="${c.fileUrl}" style="color: #d97706;">View Document</a></td>
    </tr>
  `).join("");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #d97706;">Book 2 Sign Request</h2>
      <p>A traveling member is requesting to sign Book 2 at your local.</p>
      
      <h3 style="margin-top: 16px;">Member Information</h3>
      <table style="width: 100%; border-collapse: collapse; margin: 8px 0;">
        <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Name</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${params.memberName}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Card Number</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${params.cardNumber}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Home Local</td><td style="padding: 8px; border: 1px solid #e5e7eb;">IBEW Local ${params.homeLocal}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">Classification</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${params.classification}</td></tr>
      </table>

      ${params.credentials.length > 0 ? `
        <h3 style="margin-top: 16px;">Attached Credentials</h3>
        <table style="width: 100%; border-collapse: collapse; margin: 8px 0;">
          <tr style="background: #f9fafb;">
            <th style="padding: 8px; border: 1px solid #e5e7eb; text-align: left;">Document</th>
            <th style="padding: 8px; border: 1px solid #e5e7eb; text-align: left;">Number</th>
            <th style="padding: 8px; border: 1px solid #e5e7eb; text-align: left;">Link</th>
          </tr>
          ${credentialRows}
        </table>
      ` : ""}

      ${params.notes ? `<p><strong>Notes:</strong> ${params.notes}</p>` : ""}
      
      <p style="color: #6b7280; font-size: 12px; margin-top: 24px;">
        This email was sent via the IBEW Tramp Guide PWA (ibewtrampguide.com).
      </p>
    </div>
  `;

  try {
    await getTransporter().sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_FROM_EMAIL}>`,
      to: params.toEmail,
      subject,
      html,
    });
    console.log(`[hireOnEmail] Sign book email sent to ${params.toEmail} for Local ${params.localNumber}`);
    return true;
  } catch (err: any) {
    console.error(`[hireOnEmail] Failed to send sign book email:`, err.message);
    return false;
  }
}
