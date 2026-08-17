import { describe, it, expect } from "vitest";

/**
 * Validate Twilio credentials by calling the Twilio Account API.
 * This is a live integration test that verifies the credentials are correct.
 */
describe("Twilio Credentials Validation", () => {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  it("should have Twilio environment variables set", () => {
    expect(accountSid).toBeTruthy();
    expect(authToken).toBeTruthy();
    expect(process.env.TWILIO_MESSAGING_SERVICE_SID).toBeTruthy();
  });

  it("should authenticate with Twilio API successfully", async () => {
    if (!accountSid || !authToken) {
      throw new Error("Twilio credentials not set");
    }

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}.json`,
      {
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
        },
      }
    );

    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data.sid).toBe(accountSid);
    expect(data.status).toBe("active");
    console.log(`[Twilio] Account verified: ${data.friendly_name} (${data.status})`);
  });
});
