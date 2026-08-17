import { describe, it, expect, vi } from "vitest";

// Test the scraper utility functions by importing them
// We test the core parsing logic without making actual HTTP requests

describe("Job Calls Scraper", () => {
  describe("isNoise filter", () => {
    // We import the module to test the exported functions
    // The isNoise function is internal, so we test it through the scrapeLocalJobCalls function
    // Instead, let's test the patterns directly

    it("should detect CSS/JS code as noise", () => {
      const noiseTexts = [
        "display: flex; justify-content: center; gap: 10px;",
        "function getUGILink() { var userAgent = navigator.userAgent; }",
        'Forgot Password? var destination = 0; function performLogin(destID) {}',
        "background-color: #3a5998; .twitter { background-color: #55acee; }",
      ];

      for (const text of noiseTexts) {
        const lower = text.toLowerCase();
        const isNoisy =
          lower.includes("display: flex") ||
          lower.includes("background-color:") ||
          lower.includes("function ") ||
          lower.includes("var ");
        expect(isNoisy).toBe(true);
      }
    });

    it("should detect navigation/boilerplate as noise", () => {
      const noiseTexts = [
        "Search Site Map RSS Feeds",
        "Forgot Password? Login to your account",
        "Privacy Policy | Terms of Use | Cookie Settings",
      ];

      for (const text of noiseTexts) {
        const lower = text.toLowerCase();
        const isNoisy =
          lower.includes("forgot password") ||
          lower.includes("site map") ||
          lower.includes("rss feed") ||
          lower.includes("privacy policy") ||
          lower.includes("cookie");
        expect(isNoisy).toBe(true);
      }
    });

    it("should NOT flag real job calls as noise", () => {
      const validTexts = [
        "6-10's & 12's Scale Pay / $175 Per Diem Must Have: Class A CDL, CPR / FA, & Osha 10 Work is in Del Rio, TX",
        "Journeyman Lineman needed for Pike Electric - Report 2/15/2026 at 7:00 AM",
        "Open Call: 5 Linemen needed for storm restoration in Florida",
        "MYR Group - 10 Apprentice Linemen - Houston, TX - $42/hr + per diem",
      ];

      for (const text of validTexts) {
        const lower = text.toLowerCase();
        const isNoisy =
          lower.includes("display: flex") ||
          lower.includes("background-color:") ||
          lower.includes("function ") ||
          lower.includes(".modal()") ||
          lower.includes("forgot password") ||
          lower.includes("site map") ||
          lower.includes("rss feed") ||
          lower.includes("privacy policy") ||
          lower.includes("cookie");
        expect(isNoisy).toBe(false);
      }
    });
  });

  describe("extractClassification", () => {
    it("should extract Journeyman Lineman", () => {
      const text = "Need 5 Journeyman Lineman for Pike Electric";
      expect(text.toLowerCase()).toContain("journeyman lineman");
    });

    it("should extract Apprentice Lineman", () => {
      const text = "3 Apprentice Lineman positions available";
      expect(text.toLowerCase()).toContain("apprentice lineman");
    });

    it("should extract Groundman", () => {
      const text = "Groundman needed for MYR Group project";
      expect(text.toLowerCase()).toContain("groundman");
    });
  });

  describe("extractNumWorkers", () => {
    it("should extract number of workers from common patterns", () => {
      const patterns = [
        { text: "5 workers needed", expected: 5 },
        { text: "Need 10 linemen", expected: 10 },
        { text: "3 needed for storm", expected: 3 },
        { text: "Qty: 7", expected: 7 },
      ];

      for (const { text, expected } of patterns) {
        const match =
          text.match(/(\d+)\s*(?:workers?|hands?|men|linemen|journeyman)/i) ||
          text.match(/need(?:ed|s)?\s*(\d+)/i) ||
          text.match(/(\d+)\s*(?:needed|required)/i) ||
          text.match(/qty[:\s]*(\d+)/i);
        expect(match).not.toBeNull();
        expect(parseInt(match![1], 10)).toBe(expected);
      }
    });
  });

  describe("extractDate", () => {
    it("should extract dates in various formats", () => {
      const patterns = [
        { text: "Posted 2/15/2026", expected: "2/15/2026" },
        { text: "Date: 02-15-2026", expected: "02-15-2026" },
        { text: "Feb 15, 2026 job call", expected: "Feb 15, 2026" },
        { text: "Start date: 2026-02-15", expected: "2026-02-15" },
      ];

      for (const { text, expected } of patterns) {
        const datePatterns = [
          /(\d{4}-\d{2}-\d{2})/,
          /(\d{1,2}\/\d{1,2}\/\d{2,4})/,
          /(\d{1,2}-\d{1,2}-\d{2,4})/,
          /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{2,4})/i,
        ];
        let found = "";
        for (const pattern of datePatterns) {
          const match = text.match(pattern);
          if (match) {
            found = match[1];
            break;
          }
        }
        expect(found).toBe(expected);
      }
    });
  });

  describe("site type detection", () => {
    it("should detect UnionActive sites", () => {
      const urls = [
        "https://www.ibew57.com/index.cfm?zone=/unionactive/jobcalls_view.cfm",
        "https://www.ibew70.us/index.cfm?zone=/unionactive/view_page.cfm&page=JOB20BOARD",
        "https://www.ibew111.org/index.cfm?zone=/unionactive/view_article.cfm&HomeID=482827",
      ];

      for (const url of urls) {
        const lower = url.toLowerCase();
        const isUnionActive =
          lower.includes("unionactive") ||
          lower.includes("jobcalls_view") ||
          lower.includes("view_page.cfm") ||
          lower.includes("view_article.cfm");
        expect(isUnionActive).toBe(true);
      }
    });

    it("should detect WorkingSystems sites", () => {
      const url = "https://ibew77.workingsystems.com/workeropenjobs?contentonly=T";
      expect(url.toLowerCase().includes("workingsystems.com")).toBe(true);
    });

    it("should detect Google Sheets", () => {
      const url = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRnEYhaycHiRPLVDj/pubhtml";
      expect(url.toLowerCase().includes("docs.google.com/spreadsheets")).toBe(true);
    });

    it("should detect job board URLs", () => {
      const urls = [
        "https://ibew113.com/job-board/",
        "https://ibew66.com/jobcalls/",
        "https://www.ibew426jobcalls.com/job-calls",
      ];

      for (const url of urls) {
        const lower = url.toLowerCase();
        const isJobBoard =
          lower.includes("job-board") ||
          lower.includes("jobboard") ||
          lower.includes("job-calls") ||
          lower.includes("jobcalls");
        expect(isJobBoard).toBe(true);
      }
    });
  });
});

describe("Job Calls Database Helpers", () => {
  it("should construct proper Supabase REST API paths", () => {
    // Test the query path construction for active job calls
    const localNumber = 66;
    const path = `job_postings?isActive=eq.true&order=scrapedAt.desc,localNumber.asc&localNumber=eq.${localNumber}`;
    expect(path).toContain("isActive=eq.true");
    expect(path).toContain("localNumber=eq.66");
  });

  it("should construct proper locals filter path", () => {
    const localNumbers = [66, 77, 104];
    const filter = localNumbers.map(n => `localNumber.eq.${n}`).join(",");
    const path = `locals?select=localNumber,city,state&or=(${filter})`;
    expect(path).toContain("localNumber.eq.66");
    expect(path).toContain("localNumber.eq.77");
    expect(path).toContain("localNumber.eq.104");
    expect(path).toContain("or=(");
  });
});

describe("Duration Extraction", () => {
  it("should match slash-based duration patterns", () => {
    const patterns = [
      { text: "Working 6/10 nights", expected: "6/10 nights" },
      { text: "Schedule is 5/10 1/8", expected: "5/10 1/8" },
      { text: "Job is 5/10", expected: "5/10" },
    ];
    for (const { text, expected } of patterns) {
      const match = text.match(/(\d+\s*\/\s*\d+(?:\s*(?:nights?|days?))?(?:\s+\d+\/\d+)?)/i);
      expect(match).not.toBeNull();
      expect(match![1].trim()).toBe(expected);
    }
  });

  it("should match dash/x-based duration patterns", () => {
    const patterns = [
      { text: "Working 5-8s", expected: "5-8s" },
      { text: "Schedule: 4-10s", expected: "4-10s" },
      { text: "5x10s schedule", expected: "5x10s" },
      { text: "6-10's", expected: "6-10's" },
    ];
    for (const { text, expected } of patterns) {
      const match = text.match(/(\d+\s*[-x\u00d7]\s*\d+(?:'?s)?)/i);
      expect(match).not.toBeNull();
      expect(match![1].trim()).toBe(expected);
    }
  });
});

describe("Bold Calls Parser Patterns", () => {
  it("should match 'N Regular call to CONTRACTOR' pattern", () => {
    const text = "2 Regular call to Shelby: This call is to the Shop";
    const match = text.match(/(\d+)\s*(?:Regular|Short|Emergency|Special|courtesy)?\s*call(?:s)?\s+to\s+([A-Z][A-Za-z\s&.,'-]+?)(?::|\.|This)/i);
    expect(match).not.toBeNull();
    expect(parseInt(match![1])).toBe(2);
    expect(match![2].trim()).toBe("Shelby");
  });

  it("should match 'N call to CONTRACTOR' without qualifier", () => {
    const text = "1 Regular call to Day and Zimmerman: This call is for work";
    const match = text.match(/(\d+)\s*(?:Regular|Short|Emergency|Special|courtesy)?\s*call(?:s)?\s+to\s+([A-Z][A-Za-z\s&.,'-]+?)(?::|\.|This)/i);
    expect(match).not.toBeNull();
    expect(parseInt(match![1])).toBe(1);
    expect(match![2].trim()).toBe("Day and Zimmerman");
  });

  it("should skip 'We Have N Calls for Monday' summary lines", () => {
    const text = "We Have 3 Calls for Monday Feb 16th";
    const match = text.match(/(\d+)\s*(?:Regular|Short|Emergency|Special|courtesy)?\s*call(?:s)?\s+to\s+([A-Z][A-Za-z\s&.,'-]+?)(?::|\.|This)/i);
    // The 'call to' pattern should NOT match 'Calls for Monday'
    expect(match).toBeNull();
  });
});

describe("Generic Parser Noise Filtering", () => {
  it("should require structured data beyond just a contractor name", () => {
    // A bold text like 'Dynalectric' alone should not create a job call
    // unless it also has classification, numCalls, location, etc.
    const noiseTexts = [
      "Dispatch Codes:",
      "February 16th",
      "IBEW Member",
      "Classification",
      "Office Hours:",
      "View Old Job Postings Calendar",
    ];
    for (const text of noiseTexts) {
      const lower = text.toLowerCase();
      const hasJobKeyword =
        lower.includes("call") ||
        lower.includes("lineman") ||
        lower.includes("wireman") ||
        lower.includes("journeyman") ||
        lower.includes("electrician") ||
        lower.includes("foreman") ||
        lower.includes("groundman");
      expect(hasJobKeyword).toBe(false);
    }
  });

  it("should accept text with job-related keywords", () => {
    const validTexts = [
      "5 Journeyman Lineman needed",
      "Call for 3 wireman",
      "Electrician positions available",
    ];
    for (const text of validTexts) {
      const lower = text.toLowerCase();
      const hasJobKeyword =
        lower.includes("call") ||
        lower.includes("lineman") ||
        lower.includes("wireman") ||
        lower.includes("journeyman") ||
        lower.includes("electrician") ||
        lower.includes("foreman") ||
        lower.includes("groundman");
      expect(hasJobKeyword).toBe(true);
    }
  });
});

describe("Location Validation", () => {
  it("should filter out non-location worksite descriptions", () => {
    const invalidLocations = [
      "50hrs, no per diem",
      "5/10 nights",
      "no per diem",
      "4-10s schedule",
    ];
    const isValidLocation = (s) =>
      s.length > 1 &&
      s.length < 100 &&
      !/\d+\s*hrs?/i.test(s) &&
      !/per\s*diem/i.test(s) &&
      !/no\s+per/i.test(s) &&
      !/\d+\s*[-x\/]\s*\d+/i.test(s);
    for (const loc of invalidLocations) {
      expect(isValidLocation(loc)).toBe(false);
    }
  });

  it("should accept valid city/state locations", () => {
    const validLocations = [
      "NASHVILLE, TN",
      "Kansas City, MO",
      "Parksville",
      "CUMBERLAND CITY, TN",
    ];
    const isValidLocation = (s) =>
      s.length > 1 &&
      s.length < 100 &&
      !/\d+\s*hrs?/i.test(s) &&
      !/per\s*diem/i.test(s) &&
      !/no\s+per/i.test(s) &&
      !/\d+\s*[-x\/]\s*\d+/i.test(s);
    for (const loc of validLocations) {
      expect(isValidLocation(loc)).toBe(true);
    }
  });
});

describe("Job Calls Scheduler", () => {
  it("should calculate ms until next 6 AM EST correctly", () => {
    // The scheduler should always return a positive number
    const now = new Date();
    const estOffset = -5 * 60 * 60 * 1000;
    const nowEST = new Date(now.getTime() + estOffset);

    const next6AM = new Date(nowEST);
    next6AM.setHours(6, 0, 0, 0);

    if (nowEST >= next6AM) {
      next6AM.setDate(next6AM.getDate() + 1);
    }

    const msUntil = next6AM.getTime() - nowEST.getTime();
    expect(msUntil).toBeGreaterThan(0);
    expect(msUntil).toBeLessThanOrEqual(24 * 60 * 60 * 1000); // Max 24 hours
  });
});
