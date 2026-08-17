import { describe, expect, it, vi, beforeEach } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(): { ctx: TrpcContext } {
  const user: AuthenticatedUser = {
    id: 1,
    openId: "test-user-123",
    email: "test@example.com",
    name: "Test User",
    loginMethod: "email",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  const ctx: TrpcContext = {
    user,
    req: {
      protocol: "https",
      headers: {},
      get: () => "localhost:3000",
    } as unknown as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as unknown as TrpcContext["res"],
  };

  return { ctx };
}

function createUnauthContext(): { ctx: TrpcContext } {
  const ctx: TrpcContext = {
    user: null,
    req: {
      protocol: "https",
      headers: {},
      get: () => "localhost:3000",
    } as unknown as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as unknown as TrpcContext["res"],
  };

  return { ctx };
}

// Mock the db module to control getUserProfile
vi.mock("./db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./db")>();
  return {
    ...actual,
    getUserProfile: vi.fn(),
  };
});

import * as db from "./db";

describe("formFill.generateFillScript", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns success=false when user has no profile", async () => {
    vi.mocked(db.getUserProfile).mockResolvedValue(undefined);

    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.formFill.generateFillScript();

    expect(result.success).toBe(false);
    expect(result.script).toBeNull();
    expect(result.message).toContain("No profile data found");
  });

  it("returns a self-contained fill script with embedded user data", async () => {
    vi.mocked(db.getUserProfile).mockResolvedValue({
      id: 1,
      userId: 1,
      firstName: "John",
      lastName: "Smith",
      middleName: "A",
      suffix: null,
      phone: "555-123-4567",
      email: "john@example.com",
      streetAddress: "123 Main St",
      city: "Springfield",
      state: "MO",
      zipCode: "65801",
      homeLocal: 111,
      cardNumber: "ABC123",
      classification: "Journeyman Lineman",
      bookNumber: "B456",
      cdlNumber: "CDL789",
      cdlState: "MO",
      cdlExpiration: "12/2026",
      firstAidCprExpiration: "06/2026",
      osha10: true,
      osha30: false,
      duesCurrentThrough: "03/2026",
      notes: "Test notes",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.formFill.generateFillScript();

    expect(result.success).toBe(true);
    expect(result.script).not.toBeNull();
    expect(result.script).toContain("javascript:");
    // Verify embedded data
    expect(result.script).toContain("John");
    expect(result.script).toContain("Smith");
    expect(result.script).toContain("555-123-4567");
    expect(result.script).toContain("john@example.com");
    expect(result.script).toContain("123 Main St");
    expect(result.script).toContain("Springfield");
    expect(result.script).toContain("ABC123");
    expect(result.script).toContain("Journeyman Lineman");
    // Verify it's self-contained (no fetch/API calls)
    expect(result.script).not.toContain("fetch(");
    expect(result.script).not.toContain("/api/trpc");
    // Verify it has form-filling logic
    expect(result.script).toContain("querySelectorAll");
    expect(result.script).toContain("dispatchEvent");
    // Verify the message includes field count
    expect(result.message).toMatch(/Fill script generated with \d+ data fields/);
  });

  it("handles profile with minimal data (only first name)", async () => {
    vi.mocked(db.getUserProfile).mockResolvedValue({
      id: 1,
      userId: 1,
      firstName: "Jane",
      lastName: null,
      middleName: null,
      suffix: null,
      phone: null,
      email: null,
      streetAddress: null,
      city: null,
      state: null,
      zipCode: null,
      homeLocal: null,
      cardNumber: null,
      classification: null,
      bookNumber: null,
      cdlNumber: null,
      cdlState: null,
      cdlExpiration: null,
      firstAidCprExpiration: null,
      osha10: false,
      osha30: false,
      duesCurrentThrough: null,
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.formFill.generateFillScript();

    expect(result.success).toBe(true);
    expect(result.script).toContain("Jane");
    expect(result.script).toContain("javascript:");
  });

  it("rejects unauthenticated users", async () => {
    const { ctx } = createUnauthContext();
    const caller = appRouter.createCaller(ctx);

    await expect(caller.formFill.generateFillScript()).rejects.toThrow();
  });
});

describe("formFill.generateVCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns success=false when user has no profile", async () => {
    vi.mocked(db.getUserProfile).mockResolvedValue(undefined);

    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.formFill.generateVCard();

    expect(result.success).toBe(false);
    expect(result.vcard).toBeNull();
    expect(result.message).toContain("No profile data found");
  });

  it("generates a valid vCard 3.0 with full profile data", async () => {
    vi.mocked(db.getUserProfile).mockResolvedValue({
      id: 1,
      userId: 1,
      firstName: "Elijah",
      lastName: "Smith",
      middleName: "J",
      suffix: null,
      phone: "9048851983",
      email: "eli01gq@gmail.com",
      streetAddress: "2574 aikes dr",
      city: "Hilliard",
      state: "FL",
      zipCode: "32046",
      homeLocal: 222,
      cardNumber: "7782556",
      classification: "Journeyman Lineman",
      bookNumber: "B002",
      cdlNumber: "CDL999",
      cdlState: "MO",
      cdlExpiration: "12/31/2027",
      firstAidCprExpiration: "06/30/2026",
      osha10: true,
      osha30: true,
      duesCurrentThrough: "03/2026",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.formFill.generateVCard();

    expect(result.success).toBe(true);
    expect(result.vcard).not.toBeNull();
    expect(result.filename).toBe("ibew-profile-elijah.vcf");

    // Verify vCard structure
    const vcard = result.vcard!;
    expect(vcard).toContain("BEGIN:VCARD");
    expect(vcard).toContain("VERSION:3.0");
    expect(vcard).toContain("END:VCARD");

    // Verify personal data
    expect(vcard).toContain("FN:Elijah J Smith");
    expect(vcard).toContain("N:Smith;Elijah;J;;");

    // Verify contact
    expect(vcard).toContain("TEL;TYPE=CELL:9048851983");
    expect(vcard).toContain("EMAIL:eli01gq@gmail.com");

    // Verify address
    expect(vcard).toContain("ADR;TYPE=HOME:;;2574 aikes dr;Hilliard;FL;32046;");

    // Verify IBEW info
    expect(vcard).toContain("ORG:IBEW Local 222");
    expect(vcard).toContain("TITLE:Journeyman Lineman");

    // Verify NOTE field contains IBEW-specific data
    expect(vcard).toContain("NOTE:");
    expect(vcard).toContain("Card#: 7782556");
    expect(vcard).toContain("Home Local: 222");
    expect(vcard).toContain("OSHA 10: Yes");
    expect(vcard).toContain("OSHA 30: Yes");
  });

  it("generates vCard with minimal data", async () => {
    vi.mocked(db.getUserProfile).mockResolvedValue({
      id: 1,
      userId: 1,
      firstName: "Jane",
      lastName: null,
      middleName: null,
      suffix: null,
      phone: null,
      email: null,
      streetAddress: null,
      city: null,
      state: null,
      zipCode: null,
      homeLocal: null,
      cardNumber: null,
      classification: null,
      bookNumber: null,
      cdlNumber: null,
      cdlState: null,
      cdlExpiration: null,
      firstAidCprExpiration: null,
      osha10: false,
      osha30: false,
      duesCurrentThrough: null,
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.formFill.generateVCard();

    expect(result.success).toBe(true);
    const vcard = result.vcard!;
    expect(vcard).toContain("BEGIN:VCARD");
    expect(vcard).toContain("FN:Jane");
    // Should not contain phone/email/address since they're null
    expect(vcard).not.toContain("TEL");
    expect(vcard).not.toContain("EMAIL");
    expect(vcard).not.toContain("ADR");
    expect(result.filename).toBe("ibew-profile-jane.vcf");
  });

  it("rejects unauthenticated users", async () => {
    const { ctx } = createUnauthContext();
    const caller = appRouter.createCaller(ctx);

    await expect(caller.formFill.generateVCard()).rejects.toThrow();
  });
});
