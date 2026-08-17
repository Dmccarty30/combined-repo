import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import { extractUrlFromText } from "./scraper";
import type { TrpcContext } from "./_core/context";

// ==================== extractUrlFromText Tests ====================

describe("extractUrlFromText", () => {
  it("extracts a simple https URL", () => {
    expect(extractUrlFromText("https://ibew2.org/signup")).toBe("https://ibew2.org/signup");
  });

  it("extracts URL from mixed text", () => {
    expect(
      extractUrlFromText("Sign at https://ibew111.org/form_page.cfm?formID=69925 for Book 2")
    ).toBe("https://ibew111.org/form_page.cfm?formID=69925");
  });

  it("extracts http URL", () => {
    expect(
      extractUrlFromText("http://www.ibew2.org/index.cfm?zone=/unionactive/form_page.cfm&formID=7108")
    ).toBe("http://www.ibew2.org/index.cfm?zone=/unionactive/form_page.cfm&formID=7108");
  });

  it("returns null for text without URL", () => {
    expect(extractUrlFromText("IN PERSON at the hall")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(extractUrlFromText("")).toBeNull();
  });

  it("returns null for null-like input", () => {
    expect(extractUrlFromText(null as any)).toBeNull();
  });

  it("extracts first URL when multiple are present", () => {
    const text = "https://ibew160.org/book-signing https://ibew160.org/re-registration";
    expect(extractUrlFromText(text)).toBe("https://ibew160.org/book-signing");
  });

  it("handles URL with encoded characters", () => {
    const text = "https://static1.1.sqspcdn.com/static/f/538958/28418823/1616525303690/2021+Out+of+Work+Registration+Form.pdf?token=CpUFVPyIuQ1b5A9LIlegtjPUL58%3D";
    expect(extractUrlFromText(text)).toBe(text);
  });
});

// ==================== Locals Router Tests ====================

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

function createAuthContext(): TrpcContext {
  return {
    user: {
      id: 1,
      openId: "test-user",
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

describe("locals.list", () => {
  it("returns an array of locals from the database", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.locals.list();
    expect(Array.isArray(result)).toBe(true);
    // We seeded 141 locals
    expect(result.length).toBeGreaterThan(100);
  });

  it("returns locals ordered by local number", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.locals.list();
    if (result.length > 1) {
      for (let i = 1; i < result.length; i++) {
        expect(result[i].localNumber).toBeGreaterThanOrEqual(result[i - 1].localNumber);
      }
    }
  });

  it("locals have required fields", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.locals.list();
    const first = result[0];
    expect(first).toHaveProperty("localNumber");
    expect(first).toHaveProperty("city");
    expect(first).toHaveProperty("state");
    expect(first).toHaveProperty("bookSignReq");
    expect(first).toHaveProperty("signBook2");
    expect(first).toHaveProperty("signBook2Url");
    expect(first).toHaveProperty("jobBoard");
    expect(first).toHaveProperty("jobBoardUrl");
    expect(first).toHaveProperty("jobLine");
  });
});

describe("locals.getByNumber", () => {
  it("returns a specific local by number", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.locals.getByNumber({ localNumber: 2 });
    expect(result).toBeDefined();
    expect(result?.localNumber).toBe(2);
    expect(result?.city).toBe("ST. LOUIS");
    expect(result?.state).toBe("MISSOURI");
  });

  it("returns undefined for non-existent local", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.locals.getByNumber({ localNumber: 99999 });
    expect(result).toBeUndefined();
  });
});

describe("locals with signBook2Url", () => {
  it("has locals with sign book 2 URLs", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.locals.list();
    const withSignUrl = result.filter((l: any) => l.signBook2Url);
    expect(withSignUrl.length).toBeGreaterThan(40); // We know there are ~52
  });

  it("Local #2 has a valid sign book 2 URL", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.locals.getByNumber({ localNumber: 2 });
    expect(result?.signBook2Url).toBeTruthy();
    expect(result?.signBook2Url).toContain("ibew2.org");
  });
});

describe("jobs.list", () => {
  it("returns an array (may be empty if no scraping done yet)", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.jobs.list();
    expect(Array.isArray(result)).toBe(true);
  });
});
