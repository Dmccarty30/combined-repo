/**
 * Twilio SMS Service
 * Sends SMS notifications to users via Twilio Messaging API.
 * Each notification shows: local number, city/state, number of jobs, job board URL.
 */

const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID || "";
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN || "";
const TWILIO_MESSAGING_SERVICE_SID = process.env.TWILIO_MESSAGING_SERVICE_SID || "";

interface SendSmsResult {
  success: boolean;
  messageSid?: string;
  error?: string;
}

/**
 * Send an SMS message via Twilio
 */
export async function sendSms(to: string, body: string): Promise<SendSmsResult> {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_MESSAGING_SERVICE_SID) {
    console.warn("[TwilioSMS] Missing Twilio credentials, skipping SMS");
    return { success: false, error: "Missing Twilio credentials" };
  }

  // Normalize phone number — ensure it starts with +1 for US numbers
  const normalizedPhone = normalizePhoneNumber(to);
  if (!normalizedPhone) {
    return { success: false, error: `Invalid phone number: ${to}` };
  }

  try {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
    const authHeader = `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64")}`;

    const formData = new URLSearchParams();
    formData.append("To", normalizedPhone);
    formData.append("MessagingServiceSid", TWILIO_MESSAGING_SERVICE_SID);
    formData.append("Body", body);

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error(`[TwilioSMS] API error (${response.status}):`, data.message || data);
      return { success: false, error: data.message || `HTTP ${response.status}` };
    }

    console.log(`[TwilioSMS] Message sent to ${normalizedPhone}: SID ${data.sid}`);
    return { success: true, messageSid: data.sid };
  } catch (err: any) {
    console.error("[TwilioSMS] Failed to send SMS:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Send a job calls notification SMS.
 * Each local shows: local number, city/state, job count, and job board URL.
 * No job descriptions — just the essentials for quick scanning.
 */
export async function sendJobCallsSms(
  phoneNumber: string,
  locals: Array<{
    localNumber: number;
    city: string;
    state: string;
    callCount: number;
    jobBoardUrl?: string;
  }>
): Promise<SendSmsResult> {
  const totalCalls = locals.reduce((sum, l) => sum + l.callCount, 0);
  const MAX_SMS_LENGTH = 1550; // Leave buffer under 1600

  let body = `⚡ TRAMP GUIDE: ${totalCalls} new job call${totalCalls > 1 ? "s" : ""}\n`;

  for (let i = 0; i < locals.length; i++) {
    const local = locals[i];
    let localBlock = `\n#${local.localNumber} ${local.city}, ${local.state}: ${local.callCount} job${local.callCount !== 1 ? "s" : ""}`;
    if (local.jobBoardUrl) {
      localBlock += `\n🔗 ${local.jobBoardUrl}`;
    }

    // Check if adding this local would exceed the limit
    if (body.length + localBlock.length > MAX_SMS_LENGTH - 80) {
      const remaining = locals.length - i;
      body += `\n\n...and ${remaining} more local${remaining > 1 ? "s" : ""}`;
      break;
    }

    body += localBlock;
  }

  body += `\n\nView all: ibewtrampguide.com/job-calls`;

  return sendSms(phoneNumber, body);
}

/**
 * Send a resign date reminder SMS
 */
export async function sendResignReminderSms(
  phoneNumber: string,
  locals: Array<{ localNumber: number; city: string; state: string; resignDate: string }>
): Promise<SendSmsResult> {
  let body = `📋 TRAMP GUIDE: Resign date reminder\n\n`;

  for (const local of locals.slice(0, 5)) {
    body += `#${local.localNumber} ${local.city}, ${local.state}: ${local.resignDate}\n`;
  }

  if (locals.length > 5) {
    body += `...and ${locals.length - 5} more\n`;
  }

  body += `\nView details: ibewtrampguide.com/dashboard`;

  return sendSms(phoneNumber, body);
}

/**
 * Normalize a US phone number to E.164 format (+1XXXXXXXXXX)
 */
export function normalizePhoneNumber(phone: string): string | null {
  if (!phone) return null;

  // Strip all non-digit characters
  const digits = phone.replace(/\D/g, "");

  // Handle various formats
  if (digits.length === 10) {
    return `+1${digits}`;
  } else if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  } else if (digits.length === 11 && !digits.startsWith("1")) {
    return `+${digits}`;
  } else if (phone.startsWith("+") && digits.length >= 10) {
    return `+${digits}`;
  }

  return null; // Invalid format
}

/**
 * Check if Twilio is configured and ready to send
 */
export function isTwilioConfigured(): boolean {
  return !!(TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_MESSAGING_SERVICE_SID);
}
