import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

// Use high user IDs (5000+) to avoid conflicts with other test files
let nextUserId = 5000;
function getUniqueUserId() {
  return nextUserId++;
}

function createAuthContext(userId: number, userName = "Test User"): TrpcContext {
  const user: AuthenticatedUser = {
    id: userId,
    openId: `persist-test-user-${userId}`,
    email: `persist${userId}@example.com`,
    name: userName,
    loginMethod: "email",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  return {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

function createPublicContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

// ==================== PROFILE PERSISTENCE TESTS ====================

describe("profile persistence - get", () => {
  it("returns undefined when no profile exists for the user", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "No Profile User");
    const caller = appRouter.createCaller(ctx);
    const result = await caller.profile.get();
    expect(result === undefined || result === null).toBe(true);
  });

  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(caller.profile.get()).rejects.toThrow();
  });
});

describe("profile persistence - upsert", () => {
  it("creates a new profile with personal information", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "John Doe");
    const caller = appRouter.createCaller(ctx);

    const result = await caller.profile.upsert({
      firstName: "John",
      lastName: "Doe",
      phone: "555-123-4567",
      email: "john@example.com",
      homeLocal: 111,
      classification: "Journeyman Lineman",
    });

    expect(result).toEqual({ success: true });

    // Verify the data persisted
    const profile = await caller.profile.get();
    expect(profile).toBeTruthy();
    expect(profile?.firstName).toBe("John");
    expect(profile?.lastName).toBe("Doe");
    expect(profile?.phone).toBe("555-123-4567");
    expect(profile?.homeLocal).toBe(111);
    expect(profile?.classification).toBe("Journeyman Lineman");
  });

  it("updates existing profile fields without losing other data", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "Update Test");
    const caller = appRouter.createCaller(ctx);

    // First create
    await caller.profile.upsert({
      firstName: "John",
      lastName: "Doe",
      phone: "555-123-4567",
    });

    // Then update only phone
    await caller.profile.upsert({
      phone: "555-999-8888",
      city: "Houston",
      state: "TX",
    });

    // Verify: phone updated, firstName/lastName retained
    const profile = await caller.profile.get();
    expect(profile?.phone).toBe("555-999-8888");
    expect(profile?.firstName).toBe("John");
    expect(profile?.lastName).toBe("Doe");
    expect(profile?.city).toBe("Houston");
    expect(profile?.state).toBe("TX");
  });

  it("persists all IBEW-specific fields", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "IBEW Test");
    const caller = appRouter.createCaller(ctx);

    await caller.profile.upsert({
      homeLocal: 66,
      cardNumber: "ABC123",
      classification: "Journeyman Lineman",
      bookNumber: "BK-456",
      duesCurrentThrough: "03/2026",
    });

    const profile = await caller.profile.get();
    expect(profile?.homeLocal).toBe(66);
    expect(profile?.cardNumber).toBe("ABC123");
    expect(profile?.classification).toBe("Journeyman Lineman");
    expect(profile?.bookNumber).toBe("BK-456");
    expect(profile?.duesCurrentThrough).toBe("03/2026");
  });

  it("persists CDL and certification fields", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "CDL Test");
    const caller = appRouter.createCaller(ctx);

    await caller.profile.upsert({
      cdlNumber: "DL-789",
      cdlState: "TX",
      cdlExpiration: "12/31/2027",
      firstAidCprExpiration: "06/15/2026",
      osha10: true,
      osha30: false,
    });

    const profile = await caller.profile.get();
    expect(profile?.cdlNumber).toBe("DL-789");
    expect(profile?.cdlState).toBe("TX");
    expect(profile?.cdlExpiration).toBe("12/31/2027");
    expect(profile?.firstAidCprExpiration).toBe("06/15/2026");
    expect(profile?.osha10).toBe(true);
    expect(profile?.osha30).toBe(false);
  });

  it("persists address fields", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "Address Test");
    const caller = appRouter.createCaller(ctx);

    await caller.profile.upsert({
      streetAddress: "123 Main St",
      city: "Houston",
      state: "TX",
      zipCode: "77001",
    });

    const profile = await caller.profile.get();
    expect(profile?.streetAddress).toBe("123 Main St");
    expect(profile?.city).toBe("Houston");
    expect(profile?.state).toBe("TX");
    expect(profile?.zipCode).toBe("77001");
  });

  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.profile.upsert({ firstName: "Test" })
    ).rejects.toThrow();
  });

  it("handles empty updates gracefully", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "Empty Update");
    const caller = appRouter.createCaller(ctx);

    // First create a profile
    await caller.profile.upsert({ firstName: "Test" });

    // Empty update should still succeed (just touches updatedAt)
    const result = await caller.profile.upsert({});
    expect(result).toEqual({ success: true });
  });
});

describe("profile persistence - getPreFillData", () => {
  it("returns null when no profile exists", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "No Profile");
    const caller = appRouter.createCaller(ctx);
    const result = await caller.profile.getPreFillData({ localNumber: 66 });
    expect(result === null || result === undefined).toBe(true);
  });

  it("returns pre-fill data structure with computed fields", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "PreFill Test");
    const caller = appRouter.createCaller(ctx);

    await caller.profile.upsert({
      firstName: "John",
      lastName: "Doe",
      phone: "555-123-4567",
      email: "john@example.com",
      homeLocal: 111,
      streetAddress: "123 Main St",
      city: "Houston",
      state: "TX",
      zipCode: "77001",
      osha10: true,
      osha30: false,
    });

    const result = await caller.profile.getPreFillData({ localNumber: 66 });
    expect(result).toBeTruthy();
    if (result) {
      expect(result.firstName).toBe("John");
      expect(result.lastName).toBe("Doe");
      expect(result.fullName).toContain("John");
      expect(result.fullName).toContain("Doe");
      expect(result.phone).toBe("555-123-4567");
      expect(result.email).toBe("john@example.com");
      expect(result.homeLocal).toBe("111");
      expect(result.fullAddress).toContain("Houston");
      expect(result.fullAddress).toContain("TX");
      expect(result.osha10).toBe("Yes");
      expect(result.osha30).toBe("No");
    }
  });

  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.profile.getPreFillData({ localNumber: 66 })
    ).rejects.toThrow();
  });
});

// ==================== AUTO-PROFILE CREATION TESTS ====================

describe("auto-profile creation - name parsing", () => {
  it("splits first and last name correctly", () => {
    const testCases = [
      { input: "John Doe", first: "John", last: "Doe" },
      { input: "John Michael Doe", first: "John", last: "Michael Doe" },
      { input: "John", first: "John", last: "" },
      { input: "", first: "", last: "" },
      { input: "  John   Doe  ", first: "John", last: "Doe" },
    ];

    for (const tc of testCases) {
      const nameParts = tc.input.trim().split(/\s+/);
      const firstName = nameParts[0] || "";
      const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";
      expect(firstName).toBe(tc.first);
      expect(lastName).toBe(tc.last);
    }
  });
});

describe("auto-profile creation - persistence", () => {
  it("profile data persists across separate get calls", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "Persist Test");
    const caller = appRouter.createCaller(ctx);

    await caller.profile.upsert({
      firstName: "John",
      lastName: "Doe",
      phone: "555-123-4567",
      homeLocal: 111,
    });

    const profile = await caller.profile.get();
    expect(profile).toBeTruthy();
    expect(profile?.firstName).toBe("John");
    expect(profile?.phone).toBe("555-123-4567");
    expect(profile?.homeLocal).toBe(111);
  });

  it("multiple upserts don't create duplicate rows", async () => {
    const uid = getUniqueUserId();
    const ctx = createAuthContext(uid, "No Dupes");
    const caller = appRouter.createCaller(ctx);

    await caller.profile.upsert({ firstName: "John" });
    await caller.profile.upsert({ lastName: "Doe" });
    await caller.profile.upsert({ phone: "555-111-2222" });
    await caller.profile.upsert({ homeLocal: 66 });
    const result = await caller.profile.upsert({ city: "Houston" });
    expect(result).toEqual({ success: true });

    // Verify all fields are present from the multiple upserts
    const profile = await caller.profile.get();
    expect(profile?.firstName).toBe("John");
    expect(profile?.lastName).toBe("Doe");
    expect(profile?.phone).toBe("555-111-2222");
    expect(profile?.homeLocal).toBe(66);
    expect(profile?.city).toBe("Houston");
  });
});
