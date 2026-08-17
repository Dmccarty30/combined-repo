/**
 * SMS Gateway Service — Sends SMS via email-to-SMS carrier gateways.
 * 
 * Replaces Twilio entirely. Uses the existing Gmail SMTP (emailService.ts)
 * to send plain-text emails to carrier gateway addresses like:
 *   9048851983@txt.att.net → delivers as SMS to that AT&T number
 * 
 * Carrier detection:
 *   1. If user has phoneCarrier saved in profile → use it (and optionally verify)
 *   2. If not → auto-detect via free carrier lookup API
 *   3. If lookup fails → try all major gateways (shotgun approach)
 * 
 * Zero cost. No API keys. No Twilio. Just Gmail SMTP.
 */

import nodemailer from "nodemailer";

// ============================================================================
// CARRIER GATEWAY MAP
// ============================================================================

export const CARRIER_GATEWAYS: Record<string, { sms: string; mms?: string; label: string }> = {
  att: { sms: "txt.att.net", mms: "mms.att.net", label: "AT&T / FirstNet" },
  tmobile: { sms: "tmomail.net", mms: "tmomail.net", label: "T-Mobile" },
  verizon: { sms: "vtext.com", mms: "vzwpix.com", label: "Verizon" },
  sprint: { sms: "messaging.sprintpcs.com", mms: "pm.sprint.com", label: "Sprint" },
  uscellular: { sms: "email.uscc.net", mms: "mms.uscc.net", label: "US Cellular" },
  boost: { sms: "sms.myboostmobile.com", mms: "myboostmobile.com", label: "Boost Mobile" },
  cricket: { sms: "sms.cricketwireless.net", mms: "mms.cricketwireless.net", label: "Cricket" },
  metropcs: { sms: "mymetropcs.com", mms: "mymetropcs.com", label: "Metro by T-Mobile" },
  googlefi: { sms: "msg.fi.google.com", mms: "msg.fi.google.com", label: "Google Fi" },
  consumer_cellular: { sms: "mailmymobile.net", mms: "mailmymobile.net", label: "Consumer Cellular" },
  mint: { sms: "tmomail.net", mms: "tmomail.net", label: "Mint Mobile" }, // uses T-Mobile network
  visible: { sms: "vtext.com", mms: "vzwpix.com", label: "Visible" }, // uses Verizon network
  xfinity: { sms: "vtext.com", mms: "mypixmessages.com", label: "Xfinity Mobile" }, // Verizon MVNO
  straight_talk: { sms: "vtext.com", mms: "mypixmessages.com", label: "Straight Talk" },
  tracfone: { sms: "mmst5.tracfone.com", mms: "mmst5.tracfone.com", label: "TracFone" },
  republic: { sms: "text.republicwireless.com", mms: "text.republicwireless.com", label: "Republic Wireless" },
  virgin: { sms: "vmobl.com", mms: "vmpix.com", label: "Virgin Mobile" },
};

// Carrier options for the UI dropdown
export const CARRIER_OPTIONS = Object.entries(CARRIER_GATEWAYS).map(([key, val]) => ({
  value: key,
  label: val.label,
}));

// ============================================================================
// SMTP CONFIG (reuses same Gmail credentials as emailService.ts)
// ============================================================================

const SMTP_HOST = process.env.SMTP_HOST || "smtp.gmail.com";
const SMTP_PORT = parseInt(process.env.SMTP_PORT || "587");
const SMTP_USER = process.env.SMTP_USER || "";
const SMTP_PASS = process.env.SMTP_PASS || "";
const SMTP_FROM_EMAIL = process.env.SMTP_FROM_EMAIL || "";

let smsTransporter: nodemailer.Transporter | null = null;

function getSmsTransporter(): nodemailer.Transporter {
  if (!smsTransporter) {
    smsTransporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: false,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });
  }
  return smsTransporter;
}

// ============================================================================
// TYPES
// ============================================================================

export interface SendSmsResult {
  success: boolean;
  carrier?: string;
  gateway?: string;
  error?: string;
}

// ============================================================================
// CARRIER LOOKUP (free, no API key needed)
// ============================================================================

/**
 * Attempt to detect carrier via freecarrierlookup.com
 * Falls back gracefully if blocked or rate-limited.
 */
async function lookupCarrierOnline(phoneDigits: string): Promise<string | null> {
  try {
    // Try freecarrierlookup.com (scrape the result page)
    const response = await fetch("https://freecarrierlookup.com/getcarrier.php", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept": "application/json, text/plain, */*",
        "Origin": "https://freecarrierlookup.com",
        "Referer": "https://freecarrierlookup.com/",
      },
      body: `cc=1&pn=${phoneDigits}`,
    });

    if (!response.ok) return null;

    const text = await response.text();
    
    // Try to parse as JSON first
    try {
      const data = JSON.parse(text);
      if (data.carrier) {
        return normalizeCarrierName(data.carrier);
      }
      if (data.Company) {
        return normalizeCarrierName(data.Company);
      }
    } catch {
      // Not JSON — try to extract carrier from HTML/text response
      const carrierMatch = text.match(/carrier["\s:]+([^"<\n]+)/i) ||
                          text.match(/Company["\s:]+([^"<\n]+)/i);
      if (carrierMatch) {
        return normalizeCarrierName(carrierMatch[1].trim());
      }
    }

    return null;
  } catch (err) {
    console.warn("[SmsGateway] Carrier lookup failed:", (err as Error).message);
    return null;
  }
}

/**
 * Normalize carrier name string to our internal key.
 * e.g., "AT&T Mobility" → "att", "T-Mobile USA" → "tmobile"
 */
function normalizeCarrierName(raw: string): string | null {
  const lower = raw.toLowerCase();
  
  if (lower.includes("at&t") || lower.includes("att") || lower.includes("firstnet") || lower.includes("cingular")) return "att";
  if (lower.includes("t-mobile") || lower.includes("tmobile") || lower.includes("t mobile")) return "tmobile";
  if (lower.includes("verizon") || lower.includes("vzw")) return "verizon";
  if (lower.includes("sprint")) return "sprint";
  if (lower.includes("us cellular") || lower.includes("uscellular") || lower.includes("u.s. cellular")) return "uscellular";
  if (lower.includes("boost")) return "boost";
  if (lower.includes("cricket")) return "cricket";
  if (lower.includes("metro")) return "metropcs";
  if (lower.includes("google fi") || lower.includes("fi.google")) return "googlefi";
  if (lower.includes("consumer cellular")) return "consumer_cellular";
  if (lower.includes("mint")) return "mint";
  if (lower.includes("visible")) return "visible";
  if (lower.includes("xfinity") || lower.includes("comcast")) return "xfinity";
  if (lower.includes("straight talk") || lower.includes("straighttalk")) return "straight_talk";
  if (lower.includes("tracfone") || lower.includes("trac fone")) return "tracfone";
  if (lower.includes("republic")) return "republic";
  if (lower.includes("virgin")) return "virgin";
  
  return null;
}

/**
 * Detect carrier for a phone number.
 * Priority: user-provided carrier → online lookup → null (will use shotgun)
 */
export async function detectCarrier(phoneDigits: string, userCarrier?: string | null): Promise<string | null> {
  // 1. User already told us their carrier
  if (userCarrier && CARRIER_GATEWAYS[userCarrier]) {
    return userCarrier;
  }

  // 2. Try online lookup
  const detected = await lookupCarrierOnline(phoneDigits);
  if (detected) {
    console.log(`[SmsGateway] Auto-detected carrier for ${phoneDigits}: ${detected}`);
    return detected;
  }

  // 3. Unknown — will need shotgun approach
  console.warn(`[SmsGateway] Could not detect carrier for ${phoneDigits}`);
  return null;
}

// ============================================================================
// SEND SMS VIA EMAIL GATEWAY
// ============================================================================

/**
 * Send an SMS message via email-to-SMS gateway.
 * 
 * @param to - Phone number (any format — will be normalized to 10 digits)
 * @param body - Message text (keep under 160 chars for best delivery)
 * @param userCarrier - Optional carrier key from user profile (e.g., "att", "tmobile")
 */
export async function sendSms(to: string, body: string, userCarrier?: string | null): Promise<SendSmsResult> {
  if (!SMTP_USER || !SMTP_PASS) {
    console.warn("[SmsGateway] SMTP not configured, skipping SMS");
    return { success: false, error: "SMTP not configured" };
  }

  // Normalize to 10-digit US number
  const digits = normalizeToDigits(to);
  if (!digits) {
    return { success: false, error: `Invalid phone number: ${to}` };
  }

  // Detect carrier
  const carrier = await detectCarrier(digits, userCarrier);

  if (carrier && CARRIER_GATEWAYS[carrier]) {
    // Known carrier — send to specific gateway
    const gateway = CARRIER_GATEWAYS[carrier].sms;
    const result = await sendToGateway(digits, gateway, body);
    return { ...result, carrier, gateway };
  }

  // Unknown carrier — shotgun to top 4 carriers (AT&T, T-Mobile, Verizon, Sprint)
  // This covers ~95% of US wireless subscribers
  console.log(`[SmsGateway] Unknown carrier for ${digits}, trying top carriers...`);
  const topCarriers = ["att", "tmobile", "verizon", "sprint"];
  let lastError = "";

  for (const c of topCarriers) {
    const gateway = CARRIER_GATEWAYS[c].sms;
    const result = await sendToGateway(digits, gateway, body);
    if (result.success) {
      return { ...result, carrier: c, gateway };
    }
    lastError = result.error || "";
  }

  return { success: false, error: `All gateways failed. Last error: ${lastError}` };
}

/**
 * Send email to a specific carrier gateway address
 */
async function sendToGateway(digits: string, gateway: string, body: string): Promise<SendSmsResult> {
  try {
    const transport = getSmsTransporter();
    const gatewayEmail = `${digits}@${gateway}`;

    await transport.sendMail({
      from: SMTP_FROM_EMAIL,
      to: gatewayEmail,
      subject: "", // SMS gateways ignore subject for SMS
      text: body, // Plain text only — no HTML for SMS
    });

    console.log(`[SmsGateway] SMS sent via ${gateway} to ${digits}`);
    return { success: true };
  } catch (err: any) {
    console.error(`[SmsGateway] Failed to send to ${digits}@${gateway}:`, err.message);
    return { success: false, error: err.message };
  }
}

// ============================================================================
// CONVENIENCE FUNCTIONS (drop-in replacements for Twilio functions)
// ============================================================================

/**
 * Send a job calls notification SMS.
 * Drop-in replacement for sendJobCallsSms from twilioSms.ts
 */
export async function sendJobCallsSms(
  phoneNumber: string,
  locals: Array<{
    localNumber: number;
    city: string;
    state: string;
    callCount: number;
    jobBoardUrl?: string;
  }>,
  userCarrier?: string | null
): Promise<SendSmsResult> {
  const totalCalls = locals.reduce((sum, l) => sum + l.callCount, 0);
  const MAX_SMS_LENGTH = 160; // Keep it short for gateway delivery

  let body = `TRAMP GUIDE: ${totalCalls} new call${totalCalls > 1 ? "s" : ""}\n`;

  for (let i = 0; i < locals.length; i++) {
    const local = locals[i];
    const localLine = `#${local.localNumber} ${local.city},${local.state}: ${local.callCount}\n`;

    if (body.length + localLine.length > MAX_SMS_LENGTH - 40) {
      const remaining = locals.length - i;
      body += `+${remaining} more\n`;
      break;
    }
    body += localLine;
  }

  body += `ibewtrampguide.com/job-calls`;
  return sendSms(phoneNumber, body, userCarrier);
}

/**
 * Send a resign date reminder SMS.
 * Drop-in replacement for sendResignReminderSms from twilioSms.ts
 */
export async function sendResignReminderSms(
  phoneNumber: string,
  locals: Array<{ localNumber: number; city: string; state: string; resignDate: string }>,
  userCarrier?: string | null
): Promise<SendSmsResult> {
  let body = `TRAMP GUIDE: Resign reminder\n`;
  for (const local of locals.slice(0, 3)) {
    body += `#${local.localNumber} ${local.city},${local.state}: ${local.resignDate}\n`;
  }
  if (locals.length > 3) {
    body += `+${locals.length - 3} more\n`;
  }
  body += `ibewtrampguide.com/dashboard`;
  return sendSms(phoneNumber, body, userCarrier);
}

/**
 * Check if SMS gateway is configured (just needs SMTP working)
 */
export function isSmsGatewayConfigured(): boolean {
  return !!(SMTP_USER && SMTP_PASS && SMTP_FROM_EMAIL);
}

// ============================================================================
// UTILITY
// ============================================================================

/**
 * Normalize phone to 10-digit US format (strips +1, country code, formatting)
 */
export function normalizeToDigits(phone: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return null;
}

/**
 * Normalize a US phone number to E.164 format (+1XXXXXXXXXX)
 * Kept for backward compatibility with existing code that expects this format.
 */
export function normalizePhoneNumber(phone: string): string | null {
  const digits = normalizeToDigits(phone);
  if (!digits) return null;
  return `+1${digits}`;
}
