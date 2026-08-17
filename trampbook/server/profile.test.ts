import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createAuthContext(userId = 1): TrpcContext {
  return {
    user: {
      id: userId,
      openId: `test-user-${userId}`,
      email: "test@example.com",
      name: "Test User",
      loginMethod: "email",
      role: "admin",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as TrpcContext["res"],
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
      clearCookie: () => {},
    } as TrpcContext["res"],
  };
}

// ==================== Profile Tests ====================

describe("profile.get", () => {
  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(caller.profile.get()).rejects.toThrow();
  });

  it("returns null or profile for authenticated user", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.profile.get();
    // May be null if no profile exists yet, or an object if it does
    expect(result === null || result === undefined || typeof result === "object").toBe(true);
  });
});

describe("profile.upsert", () => {
  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(caller.profile.upsert({ firstName: "Test" })).rejects.toThrow();
  });

  it("creates a new profile", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.profile.upsert({
      firstName: "John",
      lastName: "Doe",
      phone: "555-123-4567",
      email: "john@example.com",
      streetAddress: "123 Main St",
      city: "Springfield",
      state: "MO",
      zipCode: "65801",
      homeLocal: 111,
      cardNumber: "ABC123",
      classification: "Journeyman Lineman",
      bookNumber: "B001",
      cdlNumber: "CDL999",
      cdlState: "MO",
      cdlExpiration: "12/31/2027",
      firstAidCprExpiration: "06/30/2026",
      osha10: true,
      osha30: false,
      duesCurrentThrough: "03/2026",
    });
    expect(result).toEqual({ success: true });
  });

  it("can retrieve the saved profile", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const profile = await caller.profile.get();
    expect(profile).toBeDefined();
    expect(profile?.firstName).toBe("John");
    expect(profile?.lastName).toBe("Doe");
    expect(profile?.phone).toBe("555-123-4567");
    expect(profile?.homeLocal).toBe(111);
    expect(profile?.classification).toBe("Journeyman Lineman");
    expect(profile?.osha10).toBe(true);
    expect(profile?.osha30).toBe(false);
  });

  it("updates an existing profile", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    await caller.profile.upsert({
      firstName: "Jane",
      osha30: true,
    });
    const profile = await caller.profile.get();
    expect(profile?.firstName).toBe("Jane");
    expect(profile?.osha30).toBe(true);
    // Other fields should remain
    expect(profile?.lastName).toBe("Doe");
  });
});

describe("profile.getPreFillData", () => {
  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(caller.profile.getPreFillData({ localNumber: 2 })).rejects.toThrow();
  });

  it("returns pre-fill data with computed fields", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const data = await caller.profile.getPreFillData({ localNumber: 2 });
    expect(data).toBeDefined();
    expect(data?.firstName).toBe("Jane"); // Updated in previous test
    expect(data?.lastName).toBe("Doe");
    expect(data?.fullName).toContain("Jane");
    expect(data?.fullName).toContain("Doe");
    expect(data?.fullAddress).toContain("Springfield");
    expect(data?.osha10).toBe("Yes");
    expect(data?.osha30).toBe("Yes");
  });
});

// ==================== Credentials Tests ====================

describe("credentials.list", () => {
  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(caller.credentials.list()).rejects.toThrow();
  });

  it("returns an array for authenticated user", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.credentials.list();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe("credentials.upload", () => {
  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.credentials.upload({
        credentialType: "journeyman_card",
        fileBase64: "dGVzdA==", // "test" in base64
        fileName: "test.jpg",
        mimeType: "image/jpeg",
        fileSize: 4,
      })
    ).rejects.toThrow();
  });
});

// ==================== Book Signings Tests ====================

describe("bookSignings.list", () => {
  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(caller.bookSignings.list()).rejects.toThrow();
  });

  it("returns an array for authenticated user", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.bookSignings.list();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe("bookSignings.create", () => {
  it("requires authentication", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.bookSignings.create({ localNumber: 111, bookType: "book2" })
    ).rejects.toThrow();
  });

  it("creates a new book signing record", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.bookSignings.create({
      localNumber: 111,
      bookType: "book2",
      notes: "Signed via pre-fill",
    });
    expect(result).toEqual({ success: true });
  });

  it("can list the created signing", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const signings = await caller.bookSignings.list();
    expect(signings.length).toBeGreaterThan(0);
    const found = signings.find((s: any) => s.localNumber === 111);
    expect(found).toBeDefined();
    expect(found?.bookType).toBe("book2");
    expect(found?.notes).toBe("Signed via pre-fill");
  });
});
