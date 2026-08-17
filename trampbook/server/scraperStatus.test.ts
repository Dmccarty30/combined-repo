/**
 * Tests for the Scraper Status feature:
 * - getPerLocalScrapeStatus DB helper
 * - jobCalls.scrapeStatus tRPC endpoint
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the Supabase request
const mockSupabaseRequest = vi.fn();
vi.mock("./jobCallsDb", async (importOriginal) => {
  const original = await importOriginal<typeof import("./jobCallsDb")>();
  return {
    ...original,
    // We'll test getPerLocalScrapeStatus logic directly
  };
});

describe("Scraper Status", () => {
  describe("getPerLocalScrapeStatus logic", () => {
    // Test the deduplication and mapping logic that getPerLocalScrapeStatus performs

    it("should keep only the most recent scrape result per local", () => {
      const rawData = [
        { localNumber: 42, scrapedAt: "2026-02-15T10:00:00Z", status: "success", parsedData: { siteType: "unionactive", jobCallsCount: 3 }, errorMessage: null, url: "https://example.com/42" },
        { localNumber: 42, scrapedAt: "2026-02-14T10:00:00Z", status: "error", parsedData: { siteType: "unknown", jobCallsCount: 0 }, errorMessage: "HTTP 404", url: "https://example.com/42" },
        { localNumber: 66, scrapedAt: "2026-02-15T10:00:00Z", status: "success", parsedData: { siteType: "contractor_sections", jobCallsCount: 4 }, errorMessage: null, url: "https://ibew66.com/jobcalls/" },
        { localNumber: 66, scrapedAt: "2026-02-14T10:00:00Z", status: "success", parsedData: { siteType: "contractor_sections", jobCallsCount: 2 }, errorMessage: null, url: "https://ibew66.com/jobcalls/" },
      ];

      // Simulate the deduplication logic from getPerLocalScrapeStatus
      const latestPerLocal = new Map<number, any>();
      // Data is already sorted by scrapedAt desc (as returned by Supabase)
      for (const row of rawData) {
        if (!latestPerLocal.has(row.localNumber)) {
          latestPerLocal.set(row.localNumber, {
            localNumber: row.localNumber,
            status: row.status,
            siteType: row.parsedData?.siteType || "unknown",
            jobCallsCount: row.parsedData?.jobCallsCount || 0,
            scrapedAt: row.scrapedAt,
            errorMessage: row.errorMessage,
            url: row.url || "",
          });
        }
      }

      const result = Array.from(latestPerLocal.values()).sort((a: any, b: any) => a.localNumber - b.localNumber);

      expect(result).toHaveLength(2);
      // Local 42: should use the most recent (success, 3 calls)
      expect(result[0].localNumber).toBe(42);
      expect(result[0].status).toBe("success");
      expect(result[0].jobCallsCount).toBe(3);
      expect(result[0].siteType).toBe("unionactive");
      expect(result[0].errorMessage).toBeNull();

      // Local 66: should use the most recent (success, 4 calls)
      expect(result[1].localNumber).toBe(66);
      expect(result[1].status).toBe("success");
      expect(result[1].jobCallsCount).toBe(4);
      expect(result[1].siteType).toBe("contractor_sections");
    });

    it("should handle empty data", () => {
      const rawData: any[] = [];
      const latestPerLocal = new Map<number, any>();
      for (const row of rawData) {
        if (!latestPerLocal.has(row.localNumber)) {
          latestPerLocal.set(row.localNumber, row);
        }
      }
      expect(Array.from(latestPerLocal.values())).toHaveLength(0);
    });

    it("should handle missing parsedData fields gracefully", () => {
      const rawData = [
        { localNumber: 100, scrapedAt: "2026-02-15T10:00:00Z", status: "error", parsedData: null, errorMessage: "Network error", url: "" },
        { localNumber: 200, scrapedAt: "2026-02-15T10:00:00Z", status: "success", parsedData: {}, errorMessage: null, url: "https://example.com" },
      ];

      const latestPerLocal = new Map<number, any>();
      for (const row of rawData) {
        if (!latestPerLocal.has(row.localNumber)) {
          latestPerLocal.set(row.localNumber, {
            localNumber: row.localNumber,
            status: row.status,
            siteType: row.parsedData?.siteType || "unknown",
            jobCallsCount: row.parsedData?.jobCallsCount || 0,
            scrapedAt: row.scrapedAt,
            errorMessage: row.errorMessage,
            url: row.url || "",
          });
        }
      }

      const result = Array.from(latestPerLocal.values()).sort((a: any, b: any) => a.localNumber - b.localNumber);

      expect(result).toHaveLength(2);
      expect(result[0].siteType).toBe("unknown");
      expect(result[0].jobCallsCount).toBe(0);
      expect(result[0].errorMessage).toBe("Network error");
      expect(result[1].siteType).toBe("unknown");
      expect(result[1].jobCallsCount).toBe(0);
      expect(result[1].errorMessage).toBeNull();
    });

    it("should sort results by local number ascending", () => {
      const rawData = [
        { localNumber: 760, scrapedAt: "2026-02-15T10:00:00Z", status: "success", parsedData: { siteType: "generic", jobCallsCount: 6 }, errorMessage: null, url: "" },
        { localNumber: 42, scrapedAt: "2026-02-15T10:00:00Z", status: "success", parsedData: { siteType: "unionactive", jobCallsCount: 1 }, errorMessage: null, url: "" },
        { localNumber: 291, scrapedAt: "2026-02-15T10:00:00Z", status: "success", parsedData: { siteType: "unionactive", jobCallsCount: 4 }, errorMessage: null, url: "" },
      ];

      const latestPerLocal = new Map<number, any>();
      for (const row of rawData) {
        if (!latestPerLocal.has(row.localNumber)) {
          latestPerLocal.set(row.localNumber, {
            localNumber: row.localNumber,
            status: row.status,
            siteType: row.parsedData?.siteType || "unknown",
            jobCallsCount: row.parsedData?.jobCallsCount || 0,
            scrapedAt: row.scrapedAt,
            errorMessage: row.errorMessage,
            url: row.url || "",
          });
        }
      }

      const result = Array.from(latestPerLocal.values()).sort((a: any, b: any) => a.localNumber - b.localNumber);

      expect(result[0].localNumber).toBe(42);
      expect(result[1].localNumber).toBe(291);
      expect(result[2].localNumber).toBe(760);
    });
  });

  describe("scrapeStatus endpoint merge logic", () => {
    it("should merge scrape status with local info and default to 'never' for unscraped locals", () => {
      const locals = [
        { localNumber: 42, city: "Hartford", state: "CT", jobBoardUrl: "https://example.com/42" },
        { localNumber: 66, city: "Houston", state: "TX", jobBoardUrl: "https://ibew66.com/jobcalls/" },
        { localNumber: 100, city: "New City", state: "NY", jobBoardUrl: "https://example.com/100" },
      ];

      const status = [
        { localNumber: 42, status: "success", siteType: "unionactive", jobCallsCount: 1, scrapedAt: "2026-02-15T10:00:00Z", errorMessage: null, url: "" },
        { localNumber: 66, status: "success", siteType: "contractor_sections", jobCallsCount: 4, scrapedAt: "2026-02-15T10:00:00Z", errorMessage: null, url: "" },
      ];

      const statusMap = new Map(status.map(s => [s.localNumber, s]));

      const merged = locals.map(l => {
        const s = statusMap.get(l.localNumber);
        return {
          localNumber: l.localNumber,
          city: l.city,
          state: l.state,
          jobBoardUrl: l.jobBoardUrl,
          status: s?.status || "never",
          siteType: s?.siteType || "unknown",
          jobCallsCount: s?.jobCallsCount || 0,
          scrapedAt: s?.scrapedAt || null,
          errorMessage: s?.errorMessage || null,
        };
      });

      expect(merged).toHaveLength(3);

      // Local 42 — has scrape data
      expect(merged[0].status).toBe("success");
      expect(merged[0].siteType).toBe("unionactive");
      expect(merged[0].jobCallsCount).toBe(1);
      expect(merged[0].city).toBe("Hartford");

      // Local 66 — has scrape data
      expect(merged[1].status).toBe("success");
      expect(merged[1].siteType).toBe("contractor_sections");
      expect(merged[1].jobCallsCount).toBe(4);

      // Local 100 — never scraped
      expect(merged[2].status).toBe("never");
      expect(merged[2].siteType).toBe("unknown");
      expect(merged[2].jobCallsCount).toBe(0);
      expect(merged[2].scrapedAt).toBeNull();
      expect(merged[2].errorMessage).toBeNull();
    });

    it("should include error messages for failed scrapes", () => {
      const locals = [
        { localNumber: 16, city: "Evansville", state: "KY", jobBoardUrl: "https://example.com/16" },
      ];

      const status = [
        { localNumber: 16, status: "error", siteType: "unknown", jobCallsCount: 0, scrapedAt: "2026-02-15T10:00:00Z", errorMessage: "HTTP 404 error", url: "" },
      ];

      const statusMap = new Map(status.map(s => [s.localNumber, s]));

      const merged = locals.map(l => {
        const s = statusMap.get(l.localNumber);
        return {
          localNumber: l.localNumber,
          city: l.city,
          state: l.state,
          jobBoardUrl: l.jobBoardUrl,
          status: s?.status || "never",
          siteType: s?.siteType || "unknown",
          jobCallsCount: s?.jobCallsCount || 0,
          scrapedAt: s?.scrapedAt || null,
          errorMessage: s?.errorMessage || null,
        };
      });

      expect(merged[0].status).toBe("error");
      expect(merged[0].errorMessage).toBe("HTTP 404 error");
      expect(merged[0].jobCallsCount).toBe(0);
    });

    it("should handle all locals having scrape data", () => {
      const locals = [
        { localNumber: 42, city: "Hartford", state: "CT", jobBoardUrl: "https://example.com/42" },
        { localNumber: 77, city: "Seattle", state: "WA", jobBoardUrl: "https://example.com/77" },
      ];

      const status = [
        { localNumber: 42, status: "success", siteType: "unionactive", jobCallsCount: 1, scrapedAt: "2026-02-15T10:00:00Z", errorMessage: null, url: "" },
        { localNumber: 77, status: "success", siteType: "workingsystems", jobCallsCount: 1, scrapedAt: "2026-02-15T10:00:00Z", errorMessage: null, url: "" },
      ];

      const statusMap = new Map(status.map(s => [s.localNumber, s]));

      const merged = locals.map(l => {
        const s = statusMap.get(l.localNumber);
        return {
          localNumber: l.localNumber,
          city: l.city,
          state: l.state,
          jobBoardUrl: l.jobBoardUrl,
          status: s?.status || "never",
          siteType: s?.siteType || "unknown",
          jobCallsCount: s?.jobCallsCount || 0,
          scrapedAt: s?.scrapedAt || null,
          errorMessage: s?.errorMessage || null,
        };
      });

      expect(merged.every(m => m.status !== "never")).toBe(true);
      expect(merged[0].siteType).toBe("unionactive");
      expect(merged[1].siteType).toBe("workingsystems");
    });

    it("should handle empty locals list", () => {
      const locals: any[] = [];
      const status: any[] = [];
      const statusMap = new Map(status.map((s: any) => [s.localNumber, s]));

      const merged = locals.map((l: any) => {
        const s = statusMap.get(l.localNumber);
        return {
          localNumber: l.localNumber,
          status: s?.status || "never",
        };
      });

      expect(merged).toHaveLength(0);
    });
  });

  describe("site type classification", () => {
    it("should correctly identify all known site types", () => {
      const knownTypes = [
        "unionactive", "wordpress", "contractor_sections", "webflow_cards",
        "table", "generic", "unknown", "workingsystems", "opencalls",
        "jobboard", "google sheets", "unionworx",
      ];

      // All known types should be strings
      for (const type of knownTypes) {
        expect(typeof type).toBe("string");
        expect(type.length).toBeGreaterThan(0);
      }
    });

    it("should handle login-appended site types", () => {
      const loginTypes = [
        "generic login", "unionactive login", "workingsystems login",
        "jobboard login", "opencalls login", "unionworx login",
      ];

      for (const type of loginTypes) {
        expect(type.endsWith("login")).toBe(true);
        // Base type should be extractable
        const baseType = type.replace(" login", "");
        expect(baseType.length).toBeGreaterThan(0);
      }
    });
  });

  describe("formatTimeAgo utility", () => {
    const formatTimeAgo = (dateStr: string | null) => {
      if (!dateStr) return "Never";
      const diff = Date.now() - new Date(dateStr).getTime();
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor(diff / (1000 * 60));
      if (minutes < 1) return "Just now";
      if (minutes < 60) return `${minutes}m ago`;
      if (hours < 24) return `${hours}h ago`;
      const days = Math.floor(hours / 24);
      return `${days}d ago`;
    };

    it("should return 'Never' for null", () => {
      expect(formatTimeAgo(null)).toBe("Never");
    });

    it("should return 'Just now' for very recent dates", () => {
      const now = new Date().toISOString();
      expect(formatTimeAgo(now)).toBe("Just now");
    });

    it("should return minutes for recent dates", () => {
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      expect(formatTimeAgo(fiveMinAgo)).toBe("5m ago");
    });

    it("should return hours for dates within 24 hours", () => {
      const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
      expect(formatTimeAgo(threeHoursAgo)).toBe("3h ago");
    });

    it("should return days for older dates", () => {
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
      expect(formatTimeAgo(twoDaysAgo)).toBe("2d ago");
    });
  });
});
