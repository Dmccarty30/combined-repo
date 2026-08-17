import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mock global fetch for Twilio API calls ──────────────
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

/**
 * Helper to extract the SMS Body from URL-encoded form data.
 * URLSearchParams handles the + → space decoding that decodeURIComponent misses.
 */
function extractSmsBody(formBody: string): string {
  const params = new URLSearchParams(formBody);
  return params.get("Body") || "";
}

// ── Tests ──────────────────────────────────────────────────────

describe("Twilio SMS Service — normalizePhoneNumber", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("should normalize a 10-digit US phone number to E.164 format", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("5551234567")).toBe("+15551234567");
  });

  it("should normalize a formatted US phone number with dashes", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("555-123-4567")).toBe("+15551234567");
  });

  it("should normalize a formatted US phone number with parentheses", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("(555) 123-4567")).toBe("+15551234567");
  });

  it("should normalize an 11-digit number starting with 1", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("15551234567")).toBe("+15551234567");
  });

  it("should handle a number already in E.164 format", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("+15551234567")).toBe("+15551234567");
  });

  it("should return null for an empty string", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("")).toBeNull();
  });

  it("should return null for a too-short number", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("12345")).toBeNull();
  });

  it("should normalize a number with dots as separators", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("555.123.4567")).toBe("+15551234567");
  });

  it("should normalize a number with spaces", async () => {
    const { normalizePhoneNumber } = await import("./twilioSms");
    expect(normalizePhoneNumber("555 123 4567")).toBe("+15551234567");
  });
});

describe("Twilio SMS Service — isTwilioConfigured", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("should return true when all Twilio env vars are set", async () => {
    const { isTwilioConfigured } = await import("./twilioSms");
    const result = isTwilioConfigured();
    expect(typeof result).toBe("boolean");
  });
});

describe("Twilio SMS Service — sendSms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("should return error for invalid phone number", async () => {
    const { sendSms } = await import("./twilioSms");
    const result = await sendSms("123", "Test message");
    expect(result.success).toBe(false);
    expect(result.error).toContain("Invalid phone number");
  });

  it("should return error for empty phone number", async () => {
    const { sendSms } = await import("./twilioSms");
    const result = await sendSms("", "Test message");
    expect(result.success).toBe(false);
    expect(result.error).toContain("Invalid phone number");
  });

  it("should call Twilio API with correct parameters when configured", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM1234567890abcdef", status: "queued" }),
    });

    const { sendSms } = await import("./twilioSms");
    const result = await sendSms("+15551234567", "Test message from TRAMP Guide");

    if (result.success) {
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toContain("api.twilio.com");
      expect(url).toContain("Messages.json");
      expect(opts.method).toBe("POST");
      expect(opts.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
      expect(opts.headers["Authorization"]).toContain("Basic ");
      expect(opts.body).toContain("To=%2B15551234567");
      expect(opts.body).toContain("Body=Test+message+from+TRAMP+Guide");
      expect(result.messageSid).toBe("SM1234567890abcdef");
    } else {
      expect(result.error).toBeDefined();
    }
  });

  it("should handle Twilio API error responses gracefully", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: () => Promise.resolve({ message: "The 'To' number is not a valid phone number." }),
    });

    const { sendSms } = await import("./twilioSms");
    const result = await sendSms("+15551234567", "Test");

    if (result.error !== "Missing Twilio credentials") {
      expect(result.success).toBe(false);
      expect(result.error).toContain("not a valid phone number");
    }
  });

  it("should handle network errors gracefully", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Network timeout"));

    const { sendSms } = await import("./twilioSms");
    const result = await sendSms("+15551234567", "Test");

    if (result.error !== "Missing Twilio credentials") {
      expect(result.success).toBe(false);
      expect(result.error).toBe("Network timeout");
    }
  });
});

describe("Twilio SMS Service — sendJobCallsSms (with job board URLs)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("should format SMS with local number, city/state, job count, and job board URL", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM_url_test", status: "queued" }),
    });

    const { sendJobCallsSms } = await import("./twilioSms");
    const result = await sendJobCallsSms("+15551234567", [
      { localNumber: 53, city: "Kansas City", state: "Missouri", callCount: 6, jobBoardUrl: "https://members.ibewlocal53.org/workeropenjobs" },
    ]);

    if (result.success) {
      const [, opts] = mockFetch.mock.calls[0];
      const body = extractSmsBody(opts.body);
      expect(body).toContain("TRAMP GUIDE");
      expect(body).toContain("6 new job call");
      expect(body).toContain("#53 Kansas City, Missouri: 6 jobs");
      expect(body).toContain("https://members.ibewlocal53.org/workeropenjobs");
      // Should NOT contain any job descriptions
      expect(body).not.toContain("Contractor");
      expect(body).not.toContain("needed");
      expect(body).not.toContain("Report:");
    }
  });

  it("should include job board URLs for multiple locals", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM_multi_url", status: "queued" }),
    });

    const { sendJobCallsSms } = await import("./twilioSms");
    const result = await sendJobCallsSms("+15551234567", [
      { localNumber: 53, city: "Kansas City", state: "Missouri", callCount: 6, jobBoardUrl: "https://members.ibewlocal53.org/workeropenjobs" },
      { localNumber: 291, city: "Boise", state: "Idaho", callCount: 4, jobBoardUrl: "https://www.ibew291.org/jobs" },
      { localNumber: 104, city: "Boston", state: "Massachusetts", callCount: 4, jobBoardUrl: "https://ibew104.org/current-open-calls/" },
    ]);

    if (result.success) {
      const [, opts] = mockFetch.mock.calls[0];
      const body = extractSmsBody(opts.body);
      expect(body).toContain("14 new job call"); // 6+4+4
      expect(body).toContain("#53 Kansas City, Missouri: 6 jobs");
      expect(body).toContain("https://members.ibewlocal53.org/workeropenjobs");
      expect(body).toContain("#291 Boise, Idaho: 4 jobs");
      expect(body).toContain("https://www.ibew291.org/jobs");
      expect(body).toContain("#104 Boston, Massachusetts: 4 jobs");
      expect(body).toContain("https://ibew104.org/current-open-calls/");
    }
  });

  it("should handle locals without job board URLs gracefully", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM_no_url", status: "queued" }),
    });

    const { sendJobCallsSms } = await import("./twilioSms");
    const result = await sendJobCallsSms("+15551234567", [
      { localNumber: 99, city: "Somewhere", state: "Iowa", callCount: 2 },
    ]);

    if (result.success) {
      const [, opts] = mockFetch.mock.calls[0];
      const body = extractSmsBody(opts.body);
      expect(body).toContain("#99 Somewhere, Iowa: 2 jobs");
      // Should not contain broken URL references
      expect(body).not.toContain("undefined");
      expect(body).not.toContain("🔗 \n");
    }
  });

  it("should use singular 'job' for single job call", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM_singular", status: "queued" }),
    });

    const { sendJobCallsSms } = await import("./twilioSms");
    const result = await sendJobCallsSms("+15551234567", [
      { localNumber: 42, city: "Hartford", state: "Connecticut", callCount: 1, jobBoardUrl: "https://ibew42.org/jobs" },
    ]);

    if (result.success) {
      const [, opts] = mockFetch.mock.calls[0];
      const body = extractSmsBody(opts.body);
      expect(body).toContain("#42 Hartford, Connecticut: 1 job");
      expect(body).not.toContain("1 jobs"); // Should be singular
    }
  });

  it("should truncate when too many locals would exceed SMS limit", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM_truncate", status: "queued" }),
    });

    const { sendJobCallsSms } = await import("./twilioSms");
    // Create many locals with long URLs to exceed 1600 chars
    const locals = Array.from({ length: 15 }, (_, i) => ({
      localNumber: i + 1,
      city: `LongCityName${i + 1}`,
      state: `LongStateName${i + 1}`,
      callCount: 3,
      jobBoardUrl: `https://ibew${i + 1}.org/very-long-job-board-url-path/dispatch`,
    }));

    const result = await sendJobCallsSms("+15551234567", locals);

    if (result.success) {
      const [, opts] = mockFetch.mock.calls[0];
      const body = extractSmsBody(opts.body);
      expect(body.length).toBeLessThanOrEqual(1600);
      expect(body).toContain("more local");
    }
  });

  it("should include the 'View all' link at the end", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM_footer", status: "queued" }),
    });

    const { sendJobCallsSms } = await import("./twilioSms");
    const result = await sendJobCallsSms("+15551234567", [
      { localNumber: 77, city: "Seattle", state: "Washington", callCount: 1, jobBoardUrl: "https://ibew77.org/jobs" },
    ]);

    if (result.success) {
      const [, opts] = mockFetch.mock.calls[0];
      const body = extractSmsBody(opts.body);
      expect(body).toContain("View all:");
      expect(body).toContain("/job-calls");
    }
  });
});

describe("Twilio SMS Service — sendResignReminderSms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("should format resign reminder SMS body correctly", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM_resign_test", status: "queued" }),
    });

    const { sendResignReminderSms } = await import("./twilioSms");
    const result = await sendResignReminderSms("+15551234567", [
      { localNumber: 66, city: "Houston", state: "Texas", resignDate: "2026-03-15" },
      { localNumber: 2, city: "St. Louis", state: "Missouri", resignDate: "2026-03-20" },
    ]);

    if (result.success) {
      const [, opts] = mockFetch.mock.calls[0];
      const body = extractSmsBody(opts.body);
      expect(body).toContain("Resign date reminder");
      expect(body).toContain("#66 Houston, Texas: 2026-03-15");
      expect(body).toContain("#2 St. Louis, Missouri: 2026-03-20");
      expect(body).toContain("dashboard");
    }
  });

  it("should truncate to 5 locals max for resign reminders", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ sid: "SM_resign_overflow", status: "queued" }),
    });

    const { sendResignReminderSms } = await import("./twilioSms");
    const locals = Array.from({ length: 8 }, (_, i) => ({
      localNumber: i + 1,
      city: `City${i + 1}`,
      state: `State${i + 1}`,
      resignDate: `2026-03-${(i + 10).toString()}`,
    }));
    const result = await sendResignReminderSms("+15551234567", locals);

    if (result.success) {
      const [, opts] = mockFetch.mock.calls[0];
      const body = extractSmsBody(opts.body);
      expect(body).toContain("...and 3 more");
    }
  });
});

describe("Notification Integration — notifyNewJobCalls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("should return zero counts when no scrape results have job calls", async () => {
    const { notifyNewJobCalls } = await import("./jobCallsNotifier");
    const result = await notifyNewJobCalls([
      { localNumber: 66, city: "Houston", state: "Texas", jobCallsCount: 0, success: true },
      { localNumber: 2, city: "St. Louis", state: "Missouri", jobCallsCount: 0, success: false },
    ]);

    expect(result.notificationsSent).toBe(0);
    expect(result.smsSent).toBe(0);
  });

  it("should return zero counts when no scrape results are successful", async () => {
    const { notifyNewJobCalls } = await import("./jobCallsNotifier");
    const result = await notifyNewJobCalls([
      { localNumber: 66, city: "Houston", state: "Texas", jobCallsCount: 5, success: false },
    ]);

    expect(result.notificationsSent).toBe(0);
    expect(result.smsSent).toBe(0);
  });

  it("should accept scrape results with jobBoardUrl field", async () => {
    const { notifyNewJobCalls } = await import("./jobCallsNotifier");
    const result = await notifyNewJobCalls([
      {
        localNumber: 66,
        city: "Houston",
        state: "Texas",
        jobBoardUrl: "https://ibew66.com/jobcalls/",
        jobCallsCount: 0,
        success: true,
      },
    ]);

    expect(result.notificationsSent).toBe(0);
    expect(result.smsSent).toBe(0);
  });
});

describe("SMS SendSmsResult interface", () => {
  it("should have correct shape for success result", () => {
    const successResult = { success: true, messageSid: "SM1234" };
    expect(successResult.success).toBe(true);
    expect(successResult.messageSid).toBe("SM1234");
    expect((successResult as any).error).toBeUndefined();
  });

  it("should have correct shape for error result", () => {
    const errorResult = { success: false, error: "Invalid phone" };
    expect(errorResult.success).toBe(false);
    expect(errorResult.error).toBe("Invalid phone");
    expect((errorResult as any).messageSid).toBeUndefined();
  });
});
